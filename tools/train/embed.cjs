const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const meta = JSON.parse(fs.readFileSync('/tmp/cp/train/meta.json'));
  const ctx = await chromium.launchPersistentContext('/tmp/cp/pw-profile', {}); const p = ctx.pages()[0] || await ctx.newPage();
  await p.goto('http://localhost:8765/tools/train/embed.html'); await p.waitForFunction(() => window.ready);
  const out = []; const B = 200; const t0 = Date.now();
  for (let i = 0; i < meta.length; i += B) {
    const r = await p.evaluate(([fs, root]) => window.embedAll(fs, root), [meta.slice(i, i + B).map((m) => m.file), 'data/']);
    out.push(...r); console.log(out.length, ((Date.now() - t0) / 1000).toFixed(0) + 's');
  }
  fs.writeFileSync('/tmp/cp/train/emb.json', JSON.stringify(out)); await ctx.close();
})();
