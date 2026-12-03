"use client";

import { useState } from "react";

const ideas = [
  { label: "Product photo", text: "A ceramic coffee cup on a pale green studio background, soft side lighting, subtle shadow, product photography, empty space on the left for a headline." },
  { label: "Social post", text: "A cozy bookshop on a rainy evening, warm window light, editorial illustration, vertical composition, a clear focal point, no text." },
  { label: "Portrait", text: "An original character wearing a forest-green jacket, relaxed pose, natural window light, quiet studio background, editorial portrait." },
];

export default function PromptIdeas() {
  const [prompt, setPrompt] = useState<string>(ideas[0].text);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setError(false);
    } catch { setCopied(false); setError(true); }
  }
  return (
    <section id="prompt-workspace" aria-labelledby="prompt-heading" className="scroll-mt-24 rounded-3xl border border-emerald-300/20 bg-[#071612] p-5 sm:p-8">
      <h2 id="prompt-heading" className="text-2xl font-semibold text-white sm:text-3xl">Start with a clear image prompt</h2>
      <p className="mt-3 leading-7 text-slate-300">Choose an idea, make it your own, then copy it into the image workspace. These are prompt suggestions, not model outputs.</p>
      <div className="my-5 flex flex-wrap gap-3" aria-label="Prompt ideas">
        {ideas.map(idea => <button key={idea.label} type="button" onClick={() => { setPrompt(idea.text); setCopied(false); setError(false); }} className="min-h-11 rounded-xl border border-emerald-300/30 px-4 py-2 text-sm text-emerald-100 hover:bg-emerald-400/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"><span>{idea.label}</span></button>)}
      </div>
      <label htmlFor="nano-25-prompt" className="block font-medium text-white">Your image prompt</label>
      <textarea id="nano-25-prompt" value={prompt} onChange={event => { setPrompt(event.target.value); setCopied(false); }} maxLength={2000} rows={5} className="mt-3 w-full min-w-0 resize-y rounded-xl border border-white/20 bg-[#020807] p-4 text-base leading-7 text-white focus:border-emerald-300 focus:outline-none" />
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <button type="button" disabled={!prompt.trim()} onClick={copy} className="min-h-12 rounded-xl bg-emerald-400 px-6 py-3 font-semibold text-emerald-950 disabled:opacity-50"><span>Copy prompt</span></button>
        <a href="/nano-banana/#model-generator" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-emerald-300/40 px-6 py-3 text-center font-semibold text-emerald-100"><span>Open the image workspace</span></a>
      </div>
      <p role="status" className="mt-3 min-h-6 text-sm text-emerald-200"><span hidden={!copied}>Prompt copied. Paste it into the image workspace.</span><span hidden={!error}>Copy is unavailable. Select the prompt text and copy it manually.</span></p>
    </section>
  );
}
