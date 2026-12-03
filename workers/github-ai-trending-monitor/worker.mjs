import { buildFeishuPayload, buildReport, parseTrendingHtml, selectProjects } from "./report.mjs";

const TRENDING_URL = "https://github.com/trending";

export async function fetchTrending(period = "daily", fetchImpl = fetch) {
  if (!new Set(["daily", "weekly", "monthly"]).has(period)) throw new Error(`Unsupported trending period: ${period}`);
  const response = await fetchImpl(`${TRENDING_URL}?since=${period}`, {
    headers: {
      Accept: "text/html,application/xhtml+xml",
      "User-Agent": "SeedImagine-GitHub-AI-Monitor/1.0",
    },
  });
  if (!response.ok) throw new Error(`GitHub Trending request failed: ${response.status}`);
  return parseTrendingHtml(await response.text());
}

async function enrichRepository(repo, fetchImpl, githubToken) {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "SeedImagine-GitHub-AI-Monitor/1.0",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (githubToken) headers.Authorization = `Bearer ${githubToken}`;
  try {
    const response = await fetchImpl(`https://api.github.com/repos/${repo.fullName}`, { headers });
    if (!response.ok) return repo;
    const metadata = await response.json();
    return {
      ...repo,
      createdAt: metadata.created_at ?? null,
      homepage: metadata.homepage ?? null,
      license: metadata.license?.spdx_id ?? null,
      topics: Array.isArray(metadata.topics) ? metadata.topics : [],
    };
  } catch {
    return repo;
  }
}

export async function enrichRepositories(repos, fetchImpl = fetch, githubToken) {
  return Promise.all(repos.map((repo) => enrichRepository(repo, fetchImpl, githubToken)));
}

export async function sendToFeishu(webhookUrl, payload, fetchImpl = fetch) {
  if (!webhookUrl) throw new Error("Missing FEISHU_WEBHOOK_URL secret");
  const response = await fetchImpl(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify(payload),
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Feishu webhook failed: ${response.status} ${body.slice(0, 300)}`);
  let result;
  try {
    result = JSON.parse(body);
  } catch {
    result = { raw: body };
  }
  if (typeof result.code === "number" && result.code !== 0) {
    throw new Error(`Feishu webhook rejected message: ${body.slice(0, 300)}`);
  }
  return result;
}

export async function runMonitor(env, { fetchImpl = fetch, now = new Date(), push = true } = {}) {
  const [dailyRepos, weeklyRepos, monthlyRepos] = await Promise.all([
    fetchTrending("daily", fetchImpl),
    fetchTrending("weekly", fetchImpl),
    fetchTrending("monthly", fetchImpl),
  ]);
  const weeklyAll = selectProjects(weeklyRepos, Number.POSITIVE_INFINITY, now);
  const monthlyAll = selectProjects(monthlyRepos, Number.POSITIVE_INFINITY, now);
  const weeklyNames = new Set(weeklyAll.map((project) => project.fullName));
  const monthlyNames = new Set(monthlyAll.map((project) => project.fullName));
  const dailyProjects = selectProjects(dailyRepos, Number.POSITIVE_INFINITY, now).map((project) => ({
    ...project,
    alsoWeekly: weeklyNames.has(project.fullName),
    alsoMonthly: monthlyNames.has(project.fullName),
  }));
  const dailyNames = new Set(dailyProjects.map((project) => project.fullName));
  const weeklyProjects = weeklyAll
    .filter((project) => !dailyNames.has(project.fullName))
    .map((project) => ({ ...project, alsoMonthly: monthlyNames.has(project.fullName) }));
  const shownNames = new Set([...dailyNames, ...weeklyProjects.map((project) => project.fullName)]);
  const monthlyProjects = monthlyAll.filter((project) => !shownNames.has(project.fullName));
  const report = buildReport({
    dailyProjects,
    weeklyProjects,
    monthlyProjects,
    dailyScannedCount: dailyRepos.length,
    weeklyScannedCount: weeklyRepos.length,
    monthlyScannedCount: monthlyRepos.length,
    generatedAt: now,
  });
  const payloads = [
    buildFeishuPayload({ projects: dailyProjects, period: "daily", generatedAt: now }),
    buildFeishuPayload({ projects: weeklyProjects, period: "weekly", generatedAt: now }),
    buildFeishuPayload({ projects: monthlyProjects, period: "monthly", generatedAt: now }),
  ];
  if (push) {
    for (const payload of payloads) await sendToFeishu(env.FEISHU_WEBHOOK_URL, payload, fetchImpl);
  }
  return {
    report,
    dailyScannedCount: dailyRepos.length,
    weeklyScannedCount: weeklyRepos.length,
    monthlyScannedCount: monthlyRepos.length,
    dailySelectedCount: dailyProjects.length,
    weeklySelectedCount: weeklyProjects.length,
    monthlySelectedCount: monthlyProjects.length,
  };
}

function authorized(request, env) {
  const expected = env.MANUAL_TRIGGER_TOKEN;
  if (!expected) return false;
  return request.headers.get("authorization") === `Bearer ${expected}`;
}

export default {
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runMonitor(env));
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      return Response.json({ ok: true, service: "github-ai-trending-monitor" });
    }
    if (request.method === "POST" && url.pathname === "/run" && authorized(request, env)) {
      try {
        const result = await runMonitor(env);
        return Response.json({ ok: true, ...result });
      } catch (error) {
        return Response.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 502 });
      }
    }
    return new Response("Not found", { status: 404 });
  },
};
