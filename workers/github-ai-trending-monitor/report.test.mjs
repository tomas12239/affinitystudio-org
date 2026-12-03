import assert from "node:assert/strict";
import test from "node:test";
import { buildFeishuPayload, buildReport, parseTrendingHtml, selectProjects } from "./report.mjs";
import { fetchTrending, sendToFeishu } from "./worker.mjs";

const fixture = `
<article class="Box-row">
  <h2><a href="/demo/paper-banana"><span>demo /</span> paper-banana</a></h2>
  <p class="col-9 color-fg-muted my-1">Generate animated research paper videos with an AI image model.</p>
  <span itemprop="programmingLanguage">Python</span>
  <a href="/demo/paper-banana/stargazers"> 12,345 </a>
  <span>1,234 stars today</span>
</article>
<article class="Box-row">
  <h2><a href="/demo/database"><span>demo /</span> database</a></h2>
  <p class="col-9 color-fg-muted my-1">A fast relational database.</p>
  <a href="/demo/database/stargazers">900</a>
  <span>20 stars today</span>
</article>`;

test("parses GitHub Trending cards and their star counts", () => {
  const repos = parseTrendingHtml(fixture);
  assert.equal(repos.length, 2);
  assert.deepEqual(repos[0], {
    fullName: "demo/paper-banana",
    name: "paper-banana",
    url: "https://github.com/demo/paper-banana",
    description: "Generate animated research paper videos with an AI image model.",
    language: "Python",
    totalStars: 12345,
    starsToday: 1234,
  });
});

test("keeps useful visual AI projects and produces a concise report", () => {
  const projects = selectProjects(parseTrendingHtml(fixture));
  assert.equal(projects.length, 1);
  assert.equal(projects[0].category, "AI 视频");
  assert.match(projects[0].battlePlan, /paper-banana online/);

  const report = buildReport({ projects, scannedCount: 2, generatedAt: new Date("2026-08-05T22:00:00Z") });
  assert.match(report, /GitHub AI 项目雷达/);
  assert.match(report, /做什么/);
  assert.match(report, /对你的启发/);
  assert.match(report, /怎么上站/);
  assert.match(report, /paper animator（论文动画生成）/);
  assert.match(report, /12\.3K/);
  assert.doesNotMatch(report, /今日 \+1,234/);
  assert.doesNotMatch(report, /许可证|官方简介/);
});

test("keeps all AI directions without an arbitrary project limit", () => {
  const repos = Array.from({ length: 12 }, (_, index) => ({
    fullName: `demo/coding-agent-${index}`,
    name: `coding-agent-${index}`,
    url: `https://github.com/demo/coding-agent-${index}`,
    description: "An agentic AI coding tool for developers.",
    totalStars: 1000 + index,
    starsToday: 100 + index,
  }));
  assert.equal(selectProjects(repos).length, 12);
});

test("requests GitHub's monthly Trending page", async () => {
  let requestedUrl;
  const fetchMock = async (url) => {
    requestedUrl = url;
    return new Response(fixture, { status: 200 });
  };
  await fetchTrending("monthly", fetchMock);
  assert.equal(requestedUrl, "https://github.com/trending?since=monthly");
});

test("requests GitHub's weekly Trending page", async () => {
  let requestedUrl;
  const fetchMock = async (url) => {
    requestedUrl = url;
    return new Response(fixture, { status: 200 });
  };
  await fetchTrending("weekly", fetchMock);
  assert.equal(requestedUrl, "https://github.com/trending?since=weekly");
});

test("builds a compact interactive Feishu card", () => {
  const projects = selectProjects(parseTrendingHtml(fixture));
  const payload = buildFeishuPayload({ projects, generatedAt: new Date("2026-08-05T22:00:00Z") });
  assert.equal(payload.msg_type, "interactive");
  const serialized = JSON.stringify(payload);
  assert.match(serialized, /paper-banana/);
  assert.match(serialized, /12\.3K/);
  assert.match(serialized, /做什么/);
  assert.match(serialized, /对你的启发/);
  assert.match(serialized, /怎么上站/);
  assert.match(serialized, /paper animator（论文动画生成）/);
  assert.doesNotMatch(serialized, /1,234 stars today|许可证|官方简介/);
});

test("labels the monthly card separately", () => {
  const projects = selectProjects(parseTrendingHtml(fixture));
  const payload = buildFeishuPayload({ projects, period: "monthly", generatedAt: new Date("2026-08-05T22:00:00Z") });
  assert.match(JSON.stringify(payload), /GitHub AI 本月热门/);
});

test("labels the weekly card separately", () => {
  const projects = selectProjects(parseTrendingHtml(fixture));
  const payload = buildFeishuPayload({ projects, period: "weekly", generatedAt: new Date("2026-08-05T22:00:00Z") });
  assert.match(JSON.stringify(payload), /GitHub AI 本周热门/);
});

test("sends the Feishu card through an injected fetch without a real request", async () => {
  let request;
  const fetchMock = async (url, init) => {
    request = { url, init };
    return new Response(JSON.stringify({ code: 0, msg: "success" }), { status: 200 });
  };
  const payload = buildFeishuPayload({ projects: [] });
  await sendToFeishu("https://example.test/hook", payload, fetchMock);
  assert.equal(request.url, "https://example.test/hook");
  assert.deepEqual(JSON.parse(request.init.body), payload);
});

test("fails when Feishu rejects the message", async () => {
  const fetchMock = async () => new Response(JSON.stringify({ code: 19001, msg: "bad webhook" }), { status: 200 });
  await assert.rejects(() => sendToFeishu("https://example.test/hook", buildFeishuPayload({ projects: [] }), fetchMock), /rejected/);
});
