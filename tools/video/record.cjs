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
  if (warm) { // warm caches (OpenCV + CLIP) so the take has no download pauses
    await app.locator('text=Red stole (the trap)').click(); await app.locator('#mChips .chip').first().waitFor({ timeout: 120000 });
    await app.locator('#peelBtn').click(); await app.locator('#peelOut').waitFor({ state: 'visible', timeout: 300000 }); console.log('warm done'); await ctx.close(); return;
  }
  // 1. title
  await page.evaluate(() => full('Code to Cart · AI × E-commerce', 'The ₹10 coin<br>that stops returns.', 'Sellers lose margin to returns. The top reasons are <b>wrong size</b> and <b>"not as described"</b>. Both start in the listing.'));
  mark('title'); await sleep(6500);
  await page.evaluate(() => unfull());
  // 2. measure
  await page.evaluate(() => cap('1 · The Coin', 'A coin is a ruler.', 'A ₹10 coin is exactly <b>27 mm</b>. Put it next to the item, take one photo: CoinPeel finds the coin, corrects the tilt, and measures the item. <span class="m">No AI. Free. On the phone.</span>'));
  mark('measure'); await sleep(2200);
  await fr().evaluate(() => { document.querySelector('#said').value = ''; });
  await app.locator('#samples button').nth(0).click();
  await fr().evaluate(() => { document.querySelector('#said').value = ''; });
  await app.locator('#mChips .chip').first().waitFor({ timeout: 120000 });
  await sleep(1200); await scrollTo('#stage1'); await sleep(4200);
  // 3. speak
  await page.evaluate(() => cap('2 · One sentence', 'Say it in your language.', 'The seller speaks once, in Hindi: <b>"pure silk dupatta, two metres, size XL, red, ₹450"</b>. CoinPeel turns it into checkable claims.'));
  mark('speak'); await scrollTo('#s2'); await sleep(900);
  await app.locator('#said').pressSequentially('यह शुद्ध रेशम का दुपट्टा है, दो मीटर लंबा, साइज़ XL, लाल रंग, 450 रुपये', { delay: 45 });
  await sleep(1500);
  // 4. peel
  await page.evaluate(() => cap('3 · The Peel', 'AI looks. Code checks.', 'An open-source vision model on the phone reads the photo. Then plain code checks every claim against the coin and the pixels. <b>2 metres? It is 62 cm.</b> "XL" on a scarf? Meaningless. "Pure silk"? Looks synthetic.'));
  mark('peel'); await scrollTo('#s3'); await sleep(700);
  await app.locator('#peelBtn').click(); await app.locator('#peelOut').waitFor({ state: 'visible', timeout: 300000 });
  await sleep(6500);
  await page.evaluate(() => cap('3 · The Peel', 'Blocked, with a fix.', 'Return-Risk is <b>HIGH</b> and publishing is blocked. Each flag has a reason and a one-tap fix. <span class="m">Every point of risk is explained.</span>'));
  await fr().evaluate(() => window.scrollBy({ top: 300, behavior: 'smooth' })); await sleep(4000);
  await app.locator('#fixAll').click(); await sleep(2500);
  // 5. listing
  await page.evaluate(() => cap('4 · Honest listing', 'Measured. Bilingual. Signed.', 'The listing goes out in English and Hindi with the <b>measured size</b>, the <b>colour from the pixels</b>, and a <b>Proof of Measure</b> code: a hash of the numbers and the photo.'));
  mark('listing'); await scrollTo('#s4'); await sleep(1500);
  await app.locator('#pubBtn').click(); await sleep(5500);
  // 6. doorstep
  await page.evaluate(() => cap('The twist', 'The same coin, at the doorstep.', 'The buyer lays the delivered kurta flat with a ₹10 coin. CoinPeel compares it with the seller\'s Proof of Measure. <b>3.4 cm narrower → return justified</b>, in one photo, with no argument.'));
  mark('doorstep'); await fr().evaluate(() => { localStorage.removeItem('cp_last'); location.hash = '#/door'; }); // buyer side of the demo kurta listing
  await app.locator('#productCard .code').waitFor({ timeout: 120000 }); await sleep(2500);
  await app.locator('text=Smaller kurta arrived').click(); await app.locator('#bResult .verdict').waitFor({ timeout: 120000 });
  await sleep(500); await scrollTo('#bResult'); await sleep(6000);
  await page.evaluate(() => cap('The twist', 'It protects honest sellers too.', 'If the right kurta arrived, the same check says <b>"matches the listing"</b>. False "not as described" claims stop at the doorstep.'));
  await scrollTo('#buyerTool'); await sleep(800);
  await app.locator('text=Right kurta arrived').click(); await app.locator('#bResult .verdict').waitFor({ timeout: 120000 });
  await sleep(500); await scrollTo('#bResult'); await sleep(5000);
  // 7. fit twin
  await page.evaluate(() => cap('Fit Twin', 'Will it fit? Ask your own shirt.', 'Before buying, lay your best-fitting tee flat with the coin. <b>"0.7 cm wider than yours: fits like your own."</b> No size chart guessing.'));
  mark('fit'); await scrollTo('#modeSw'); await sleep(600);
  await app.locator('#modeSw button[data-m=fit]').click(); await sleep(1200);
  await app.locator('text=My favourite t-shirt').click(); await app.locator('#bResult .verdict').waitFor({ timeout: 120000 });
  await sleep(500); await scrollTo('#bResult'); await sleep(5500);
  // 8. numbers + end
  await page.evaluate(() => full('Cost is a feature', '₹0.00 per listing.', 'Measuring is plain code. The AI runs on the phone. The photo never leaves it. A cloud model is optional, with the seller\'s own key, only for unsure cases.',
    [['1.2%', 'median size error, 24 test scenes'], ['0', 'server calls'], ['~1 s', 'measure + peel on a laptop'], ['22/22', 'automated tests pass']]));
  mark('numbers'); await sleep(8000);
  await page.evaluate(() => full('CoinPeel · Team OnionCore', 'List honestly. Buy confidently.<br>Return less.', 'Open source · runs in any phone browser · Hindi, English, Bengali<br><span class="m">github.com/oniondas/coinpeel</span>'));
  mark('end'); await sleep(6000);
  await ctx.close();
  console.log('video saved in', outDir);
})();
