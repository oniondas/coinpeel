// Records the demo video: real app in a phone frame + captions. Usage: node record.cjs <baseURL> <outDir> [warm]
const { chromium } = require('playwright');
const [base, outDir, warm] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const ctx = await chromium.launchPersistentContext('/tmp/cp/pw-profile', { viewport: { width: 1920, height: 1080 },
    ...(warm ? {} : { recordVideo: { dir: outDir, size: { width: 1920, height: 1080 } } }) });
  const page = ctx.pages()[0] || await ctx.newPage();
  page.on('pageerror', (e) => console.log('[err]', e.message));
  await page.goto(`${base}/tools/video/stage.html`);
  const app = page.frameLocator('#app');
  const fr = () => page.frames().find((f) => f.url().includes('index.html'));
  await page.waitForFunction(() => window.cap);
  await sleep(1500);
  const scrollTo = (sel) => fr().evaluate((s) => document.querySelector(s).scrollIntoView({ behavior: 'smooth', block: 'start' }), sel);
  const T0 = Date.now(); const mark = (n) => console.log(`${((Date.now() - T0) / 1000).toFixed(1)}s ${n}`);
  const ready1 = () => app.locator('#next1:not([disabled])').waitFor({ timeout: 120000 });
  if (warm) { // warm caches (OpenCV + CLIP) so the take has no download pauses
    await app.locator('#samples button').nth(0).click(); await ready1(); await app.locator('#next1').click();
    await app.locator('#peelBtn').click(); await app.locator('#peelOut').waitFor({ state: 'visible', timeout: 300000 }); console.log('warm done'); await ctx.close(); return;
  }
  // 1. title
  await page.evaluate(() => full('Code to Cart · AI × E-commerce', 'The ₹10 coin<br>that stops returns.', 'Sellers lose margin to returns. The top reasons are <b>wrong size</b> and <b>"not as described"</b>. Both start in the listing.'));
  mark('title'); await sleep(6500);
  await page.evaluate(() => unfull());
  // 2. measure
  await page.evaluate(() => cap('1 · The coin', 'A coin is a ruler.', 'A ₹10 coin is exactly <b>27 mm</b> across, so one photo measures the item. One picture, one spoken sentence and one big button per step. <span class="m">Plain geometry on the phone, at no cost.</span>'));
  mark('measure'); await sleep(3200);
  await app.locator('#samples button').nth(0).click(); await ready1();
  await sleep(800); await scrollTo('#stage1'); await sleep(4500);
  // 3. speak
  await page.evaluate(() => cap('2 · One sentence', 'Say it in your language.', 'The seller presses the mic and speaks once, in English, Hindi or Bengali: <b>"pure silk dupatta, 2 metres long, size XL, red, ₹450"</b>. CoinPeel turns it into checkable claims.'));
  mark('speak'); await app.locator('#next1').click(); await sleep(900);
  await fr().evaluate(() => { document.querySelector('#said').value = ''; });
  await app.locator('#said').pressSequentially('Pure silk dupatta, 2 metres long, size XL, red, Rs 450', { delay: 55 });
  await sleep(1500);
  // 4. peel
  await page.evaluate(() => cap('3 · The check', 'AI looks, code checks.', 'An open-source vision model on the phone reads the photo. Then plain code checks every claim against the coin and the pixels. <b>2 metres? It is 62 cm.</b> "XL" on a scarf? Meaningless. "Pure silk"? Looks synthetic.'));
  mark('peel'); await app.locator('#peelBtn').click(); await app.locator('#peelOut').waitFor({ state: 'visible', timeout: 300000 });
  await sleep(600); await scrollTo('#st3'); await sleep(5500);
  await page.evaluate(() => cap('3 · The check', 'A red light, with a fix.', 'A spoken warning: <b>don\'t sell it like this, it will come back.</b> Return risk 76 of 100, and publishing stays blocked until the claims match the photo. Every flag has a reason and a one-tap fix.'));
  await fr().evaluate(() => window.scrollBy({ top: 420, behavior: 'smooth' })); await sleep(4500);
  await app.locator('#fixAll').click(); await sleep(2500);
  // 5. listing
  await page.evaluate(() => cap('4 · Honest listing', 'Measured, honest, signed.', 'The listing goes out in plain English (Hindi with one tap) with the <b>measured size</b>, the <b>colour from the pixels</b>, and a <b>Proof of Measure</b> code: a hash of the numbers and the photo.'));
  mark('listing'); await scrollTo('#dots'); await sleep(1800); await fr().evaluate(() => document.querySelector('#pubBtn')?.scrollIntoView({ behavior: 'smooth', block: 'center' })); await sleep(1600);
  await app.locator('#pubBtn').click(); await sleep(1200); await fr().evaluate(() => document.querySelector('#listingOut .proof')?.scrollIntoView({ behavior: 'smooth', block: 'center' })); await sleep(4500);
  // 6. doorstep
  await page.evaluate(() => cap('5 · Doorstep', 'The same coin, at the doorstep.', 'The buyer lays the delivered kurta flat with a ₹10 coin. CoinPeel compares it with the seller\'s Proof of Measure. <b>2.9 cm narrower across the chest, so the return is justified</b>, from one photo and with no argument.'));
  mark('doorstep'); await fr().evaluate(() => { localStorage.removeItem('cp_last'); location.hash = '#door'; window.scrollTo(0, 0); });
  await app.locator('#productCard .pcard').waitFor({ timeout: 120000 }); await sleep(2500);
  await app.locator('#bSamples button').nth(1).click(); await app.locator('#bResult .verdict').waitFor({ timeout: 120000 });
  await sleep(500); await scrollTo('#bResult'); await sleep(6000);
  await page.evaluate(() => cap('5 · Doorstep', 'It protects honest sellers too.', 'If the right kurta arrived, the same check shows a <b>green tick: "the right item arrived"</b>. False "not as described" claims stop at the doorstep.'));
  await scrollTo('#buyerTool'); await sleep(800);
  await app.locator('#bSamples button').nth(0).click(); await app.locator('#bResult .verdict.ok').waitFor({ timeout: 120000 });
  await sleep(500); await scrollTo('#bResult'); await sleep(5000);
  // 7. fit twin
  await page.evaluate(() => cap('6 · Fit check', 'Will it fit? Ask your own shirt.', 'Before buying, lay your best-fitting tee flat with the coin. <b>"0.8 cm narrower than yours: fits like your own."</b> No guessing from a size chart.'));
  mark('fit'); await fr().evaluate(() => { localStorage.removeItem('cp_last'); location.hash = '#fit'; window.scrollTo(0, 0); });
  await app.locator('#productCard .pcard').waitFor({ timeout: 120000 }); await sleep(1500);
  await app.locator('#bSamples button').nth(0).click(); await app.locator('#bResult .verdict').waitFor({ timeout: 120000 });
  await sleep(500); await scrollTo('#bResult'); await sleep(5500);
  // 8. numbers + end
  await page.evaluate(() => full('Cost is a feature', '₹0.00 per listing.', 'Measuring is plain code. The AI runs on the phone. The photo never leaves it. A cloud model is optional, with the seller\'s own key, only for unsure cases.',
    [['0.7 %', 'median size error, 24 test scenes'], ['0', 'server calls'], ['~2 s', 'measure and AI check'], ['₹0.00', 'per listing']]));
  mark('numbers'); await sleep(8000);
  await page.evaluate(() => full('CoinPeel · Team OnionCore', 'List honestly. Buy confidently.<br>Return less.', 'Open source. Runs in any phone browser, in English, Hindi and Bengali.<br><span class="m">github.com/oniondas/coinpeel</span>'));
  mark('end'); await sleep(6000);
  await ctx.close();
  console.log('video saved in', outDir);
})();
