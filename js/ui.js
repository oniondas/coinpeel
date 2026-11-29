// CoinPeel UI kit: pictograms, spoken guidance (3 languages), sound cues.
// Built for people who can't read: every step is a picture, a spoken sentence, one big button and a colour.

export const LANGS = { hi: { glyph: 'अ', name: 'हिन्दी', speech: 'hi-IN' }, en: { glyph: 'A', name: 'English', speech: 'en-IN' }, bn: { glyph: 'অ', name: 'বাংলা', speech: 'bn-IN' } };

export const T = {
  hi: {
    tab_sell: 'बेचो', tab_fit: 'फिट', tab_door: 'डिलीवरी', r1: 'फोटो', r2: 'बोलो', r3: 'जाँच', r4: 'लिस्ट', coin: 'सिक्का', trysample: 'या नमूना आज़माओ', trysaying: 'या ऐसे बोलो', measuring: 'नाप रहे हैं', whatis: 'यह क्या है?', fix: 'ठीक करो', pub: 'लिस्टिंग बनाओ', share: 'ग्राहक को भेजो', newl: 'नई लिस्टिंग', copied: 'लिंक कॉपी हो गया', c_what: 'क्या', c_fabric: 'कपड़ा', c_size: 'साइज़', c_colour: 'रंग', c_price: 'दाम', size: 'साइज़', colour: 'रंग', tiltfixed: 'झुकाव ठीक किया', badphoto: 'यह फोटो नहीं खुली। दूसरी फोटो लो।', listed: 'लिस्टिंग', yours: 'आपका', delivered: 'जो आया',
    s1: 'सिक्का रखो, फोटो लो', s1say: 'चीज़ को ज़मीन पर फैलाओ। बगल में दस रुपये का सिक्का रखो। ऊपर से फोटो लो।',
    s2: 'बोलो क्या बेच रहे हो', s2say: 'माइक दबाओ और एक लाइन में बताओ: क्या है, कपड़ा, साइज़, रंग और दाम।',
    s3: 'जाँच', s3say: 'अब हम आपकी बात को फोटो से मिलाते हैं।',
    s4: 'लिस्टिंग तैयार', s4say: 'आपकी लिस्टिंग तैयार है। नाप सिक्के से लिया गया है।',
    ok: 'सब सही है', warn: 'कुछ ठीक करना है', bad: 'ऐसे मत बेचो, ग्राहक लौटा देगा',
    fit: 'क्या फिट होगा?', fitsay: 'अपनी सबसे सही कमीज़ फैलाओ, बगल में सिक्का रखो, फोटो लो।',
    door: 'सामान सही आया?', doorsay: 'आया हुआ सामान फैलाओ, बगल में सिक्का रखो, फोटो लो।',
    doorok: 'सही सामान आया है', doorbad: 'गलत सामान आया है। वापस करो।',
    k_auto: 'अपने आप', k_top: 'टी-शर्ट / कुर्ता', k_bottom: 'शॉर्ट्स / पैंट', k_socks: 'मोज़े', k_flat: 'और कुछ', k_rect: 'चौकोर', coinok: 'दूसरा सिक्का भी मेल खाता है', frames: 'फ्रेम', thick: 'मोटा सामान? ऊपर से एक और फोटो', arbtn: 'AR से पक्का करो', or_n_h: 'पूरा अनुभव, मुफ़्त', or_n_p: 'OpenRouter से एक टैप में लॉगिन करो: AI जाँच आपके अपने मुफ़्त खाते पर चलेगी, कोई key नहीं डालनी।', or_n_go: 'OpenRouter से लॉगिन', or_n_x: 'बाद में', ar_denied: 'AR शुरू नहीं हुआ: अनुमति नहीं मिली', ar_denied_how: 'सिक्के वाला नाप ठीक है। AR के लिए: Chrome में इस साइट को कैमरा की अनुमति दो, और Play Store से "Google Play Services for AR" अपडेट करो। फिर दोबारा दबाओ।', ar_fail: 'इस फ़ोन पर AR नहीं चला', ar_fail_how: 'सिक्के वाला नाप ठीक है, AR सिर्फ दूसरी जाँच है।', topview: 'ऊपर से देखो', topcap: 'ऊपर से सीधा देखा गया (पर्सपेक्टिव ठीक किया), जाली = 1 cm:', ag_or_in: 'OpenRouter से लॉगिन (मुफ़्त मॉडल, key नहीं डालनी)', ag_or_out: 'OpenRouter से लॉगआउट', ag_or_ok: 'OpenRouter से जुड़ गए: मुफ़्त मॉडल चालू', ag_or_bye: 'OpenRouter से लॉगआउट हुए', ag_via_openrouter: 'आपके OpenRouter खाते से चल रहा है (मुफ़्त मॉडल)।', ag_look: 'देखा', ag_measure: 'नापा', ag_check: 'जाँचा', ag_fix: 'फिर नापा', ag_calls: 'कॉल', ag_unsure: 'एजेंट पक्का नहीं है: लाइन खुद जाँचो', ag_replay: 'रिकॉर्ड किया असली Gemini जवाब', ag_via_own: 'आपकी key से चल रहा है।', ag_via_shared: 'CoinPeel की डेमो key से चल रहा है (सीमित)। अपनी key डालो तो बिना सीमा।', ag_via_replay: 'बिना key: सैंपल फोटो पर असली Gemini जवाब दोबारा चलते हैं। लाइव के लिए फ्री key डालो।', ag: 'एजेंट', ag_title: 'एजेंट मोड', ag_on: 'एजेंट चालू', ag_key: 'Gemini API key', ag_note: 'हर फोटो की छोटी कॉपी Google Gemini को जाती है। फ्री key से चलता है। key सिर्फ इसी फ़ोन में रहती है।', ag_get: 'फ्री key बनाओ', ag_save: 'सेव', ag_checking: 'एजेंट फोटो देख रहा है…', ag_fixed: 'एजेंट ने ठीक किया', ag_ok: 'एजेंट भी सहमत है', ag_off: 'एजेंट नहीं चला, फ़ोन वाला नाप', ag_coin: 'सिक्का', ag_outline: 'लाइन', ag_type: 'सामान का प्रकार', ag_our_fail: 'जो फोटो फ़ोन नहीं पढ़ पाया', ag_spread: 'बाँहें / पैर फैलाकर बिछाओ', ag_model: 'मॉडल', ag_fast: 'तेज़: Gemini 3.1 Flash-Lite', ag_haiku: 'बैकअप: Claude Haiku 5.5', ag_precise: 'सटीक: Gemini Robotics-ER 2 (preview)', arwhy: 'यह फ़ोन खुद भी नाप सकता है। सिक्का और AR मिलकर ज़्यादा सटीक नाप देते हैं।', arfused: 'AR + सिक्का', ar_c1: 'एक बगल (आर्मपिट) की सिलाई पर निशाना लगाओ, निशान दबाओ', ar_c2: 'अब दूसरी बगल', ar_l1: 'कॉलर के पास कंधे पर निशाना', ar_l2: 'अब नीचे का किनारा', ar_w1: 'कमरबंद का एक सिरा', ar_w2: 'कमरबंद का दूसरा सिरा', ar_t1: 'कमरबंद का ऊपरी किनारा', ar_t2: 'अब पैर का निचला किनारा', arclose: 'बंद', armark: 'निशान', ar_a1: 'लंबाई के एक सिरे पर निशाना लगाओ, निशान दबाओ', ar_a2: 'अब दूसरा सिरा', ar_b1: 'चौड़ाई का एक किनारा', ar_b2: 'चौड़ाई का दूसरा किनारा', len: 'लंबाई', wid: 'चौड़ाई', aragree: 'AR भी यही कहता है', ardis: 'AR और सिक्का मेल नहीं खाते: फिर से फोटो लो', height: 'ऊँचाई', learned: 'इस सतह पर आप अक्सर लाइन ठीक करते हो। डिब्बा जाँच लो।', coinwrong: 'सिक्का जाँचो', k_round: 'गोल', adjust: 'खुद ठीक करो', adjusting: 'डिब्बे के कोने खींचो, गोला सिक्के पर रखो', markit: 'डिब्बा सामान के चारों ओर खींचो और गोला सिक्के पर रखो', done: 'हो गया', diam: 'व्यास', checkol: 'लाइन देखो। गलत हो तो खुद ठीक करो।', marked: 'आपने निशान लगाया', retake: 'फिर से फोटो लो', camera: 'फोटो लो', tapcoin: 'फोटो में सिक्के पर टैप करो', m_chest: 'छाती', m_foot: 'पंजा (एड़ी से अंगूठा)', m_cuff: 'ऊपर का हिस्सा', m_length: 'लंबाई', m_waist: 'कमर', m_leg: 'मोहरी', m_along: 'पूरी लंबाई', m_width: 'चौड़ाई', m_span: 'फैलाव', aslaid: 'cm, जैसा बिछा है (बाँहें फैलाओ)', camRetry: 'कैमरा नहीं खुला। फोटो लो दोबारा दबाओ, फ़ोन का कैमरा खुलेगा।', gallery: 'गैलरी', speak: 'बोलो', check: 'जाँचो', fixall: 'सब ठीक करो', publish: 'बेचो', next: 'आगे',
    measured: 'नाप', said: 'आपने कहा', found: 'फोटो में', try: 'देखो कैसे', listening: 'सुन रहे हैं…', level: 'सीधा है, फोटो ले रहे हैं', photocheck: 'फोटो जाँच', almost: 'थोड़ा और सीधा रखो',
  },
  en: {
    tab_sell: 'Sell', tab_fit: 'Fit check', tab_door: 'Doorstep', r1: 'Photo', r2: 'Say', r3: 'Check', r4: 'List', coin: 'Coin', trysample: 'Or try a sample', trysaying: 'Or try saying', measuring: 'Measuring', whatis: 'What is it?', fix: 'Fix', pub: 'Publish listing', share: 'Share with buyers', newl: 'New listing', copied: 'Link copied', c_what: 'what', c_fabric: 'fabric', c_size: 'size', c_colour: 'colour', c_price: 'price', size: 'Size', colour: 'colour', tiltfixed: 'tilt fixed', badphoto: 'This photo could not be opened. Try another one.', listed: 'listing', yours: 'yours', delivered: 'delivered',
    s1: 'Coin down, take a photo', s1say: 'Lay the item flat. Put a ten rupee coin next to it. Take the photo from straight above.',
    s2: 'Say what you are selling', s2say: 'Press the mic and say one sentence: what it is, the fabric, size, colour and price.',
    s3: 'Check', s3say: 'Now we match your words with the photo.',
    s4: 'Listing ready', s4say: 'Your listing is ready. The size was measured with the coin.',
    ok: 'All correct', warn: 'Something to fix', bad: 'Don’t sell it like this: it will come back',
    fit: 'Will it fit?', fitsay: 'Lay your best-fitting shirt flat, put the coin next to it, take a photo.',
    door: 'Right item delivered?', doorsay: 'Lay the delivered item flat, put the coin next to it, take a photo.',
    doorok: 'The right item arrived', doorbad: 'Wrong item. Return it.',
    k_auto: 'Auto', k_top: 'T-shirt / kurta', k_bottom: 'Shorts / pants', k_socks: 'Socks', k_flat: 'Other', k_rect: 'Rectangle', coinok: 'second coin agrees', frames: 'frames', thick: 'Thick item? Add a photo from higher up', arbtn: 'Confirm with AR', or_n_h: 'Get the full experience, free', or_n_p: 'Sign in with OpenRouter in one tap: the AI check runs on your own free account, with no key to paste.', or_n_go: 'Sign in with OpenRouter', or_n_x: 'Later', ar_denied: 'AR did not start: permission not given', ar_denied_how: 'The coin measurement above stands. For AR: allow Camera for this site in Chrome (lock icon > Permissions), and install or update "Google Play Services for AR" from the Play Store. Then tap again.', ar_fail: 'AR is not available on this phone', ar_fail_how: 'The coin measurement above stands; AR is only a second check.', topview: 'Top view', topcap: 'Straightened top view (perspective removed), grid = 1 cm:', ag_or_in: 'Sign in with OpenRouter (free models, no key to paste)', ag_or_out: 'Sign out of OpenRouter', ag_or_ok: 'Signed in with OpenRouter: free model on', ag_or_bye: 'Signed out of OpenRouter', ag_via_openrouter: 'Running on your OpenRouter account (free model).', ag_look: 'Look', ag_measure: 'Measure', ag_check: 'Check', ag_fix: 'Fix', ag_calls: 'calls', ag_unsure: 'The agent is not sure: check the outline', ag_replay: 'replay of a recorded real AI answer', ag_via_own: 'Running on your own key.', ag_via_shared: 'Running live on CoinPeel: Gemini 3.1 Flash-Lite, Claude Haiku 5.5 as backup.', ag_via_replay: 'No key: on the sample photos, real recorded Gemini answers are replayed. Add a free key to run it live on your photos.', ag: 'Agent', ag_title: 'Agent mode', ag_on: 'Agent on', ag_key: 'Gemini API key', ag_note: 'Sends a small copy of each photo to Google Gemini through CoinPeel (Claude Haiku if Gemini is busy). No key needed; your own free Gemini key is optional and stays on this phone.', ag_get: 'Get a free key', ag_save: 'Save', ag_checking: 'Agent is checking the photo…', ag_fixed: 'Agent fixed', ag_ok: 'Agent agrees', ag_off: 'Agent unavailable, on-device result', ag_coin: 'the coin', ag_outline: 'the outline', ag_type: 'the item type', ag_our_fail: 'a photo the phone could not read', ag_spread: 'Spread the sleeves or legs flat', ag_model: 'Model', ag_fast: 'Fast: Gemini 3.1 Flash-Lite', ag_haiku: 'Backup: Claude Haiku 5.5', ag_precise: 'Precise: Gemini Robotics-ER 2 (preview)', arwhy: 'This phone can measure too. The coin and AR together give a sharper number.', arfused: 'AR + coin', ar_c1: 'Aim at one armpit seam, tap Mark', ar_c2: 'Now the other armpit', ar_l1: 'Aim at the shoulder next to the collar', ar_l2: 'Now the bottom hem', ar_w1: 'One end of the waistband', ar_w2: 'The other end of the waistband', ar_t1: 'Top edge of the waistband', ar_t2: 'Now the bottom of the leg', arclose: 'Close', armark: 'Mark', ar_a1: 'Aim at one end of the length, tap Mark', ar_a2: 'Now the other end', ar_b1: 'One side of the width', ar_b2: 'The other side', len: 'Length', wid: 'Width', aragree: 'AR agrees with the coin', ardis: 'AR and the coin disagree: take the photo again', height: 'height', learned: 'On this surface you usually fix the outline. Check the box.', coinwrong: 'Check the coin', k_round: 'Round', adjust: 'Adjust', adjusting: 'Drag the box corners to the item, and the circle onto the coin', markit: 'Drag the box around the item and the circle onto the coin', done: 'Done', diam: 'Diameter', checkol: 'Check the outline. If it is off, adjust it.', marked: 'marked by you', retake: 'Take the photo again', camera: 'Take photo', tapcoin: 'Tap the coin in the photo', m_chest: 'Chest', m_foot: 'Foot (heel to toe)', m_cuff: 'Leg (cuff to heel)', m_length: 'Length', m_waist: 'Waist', m_leg: 'Leg opening', m_along: 'Length along', m_width: 'Width', m_span: 'Span', aslaid: 'cm as laid (spread the sleeves)', camRetry: 'Live camera was blocked. Tap Take photo again to use the phone camera.', gallery: 'Gallery', speak: 'Speak', check: 'Check', fixall: 'Fix all', publish: 'Sell', next: 'Next',
    measured: 'Measured', said: 'You said', found: 'Photo says', try: 'Show me', listening: 'Listening…', level: 'Level: taking the photo', photocheck: 'Photo check', almost: 'Hold it a little flatter',
  },
  bn: {
    tab_sell: 'বিক্রি', tab_fit: 'ফিট', tab_door: 'ডেলিভারি', r1: 'ছবি', r2: 'বলো', r3: 'যাচাই', r4: 'লিস্ট', coin: 'কয়েন', trysample: 'অথবা নমুনা দেখো', trysaying: 'অথবা এভাবে বলো', measuring: 'মাপা হচ্ছে', whatis: 'এটা কী?', fix: 'ঠিক করো', pub: 'লিস্টিং বানাও', share: 'ক্রেতাকে পাঠাও', newl: 'নতুন লিস্টিং', copied: 'লিঙ্ক কপি হয়েছে', c_what: 'কী', c_fabric: 'কাপড়', c_size: 'সাইজ', c_colour: 'রং', c_price: 'দাম', size: 'সাইজ', colour: 'রং', tiltfixed: 'হেলানো ঠিক করা হয়েছে', badphoto: 'এই ছবি খোলা গেল না। অন্য ছবি নাও।', listed: 'লিস্টিং', yours: 'তোমার', delivered: 'যা এসেছে',
    s1: 'কয়েন রাখো, ছবি তোলো', s1say: 'জিনিসটা মেঝেতে ছড়িয়ে রাখো। পাশে দশ টাকার কয়েন রাখো। উপর থেকে ছবি তোলো।',
    s2: 'বলো কী বিক্রি করছ', s2say: 'মাইক টেপো আর এক লাইনে বলো: কী জিনিস, কাপড়, সাইজ, রং আর দাম।',
    s3: 'যাচাই', s3say: 'এবার তোমার কথা ছবির সাথে মেলানো হচ্ছে।',
    s4: 'লিস্টিং তৈরি', s4say: 'তোমার লিস্টিং তৈরি। মাপ কয়েন দিয়ে নেওয়া হয়েছে।',
    ok: 'সব ঠিক আছে', warn: 'কিছু ঠিক করতে হবে', bad: 'এভাবে বিক্রি কোরো না, ফেরত আসবে',
    fit: 'ফিট হবে?', fitsay: 'তোমার সবচেয়ে ঠিক জামাটা ছড়িয়ে রাখো, পাশে কয়েন রাখো, ছবি তোলো।',
    door: 'ঠিক জিনিস এসেছে?', doorsay: 'যে জিনিস এসেছে সেটা ছড়িয়ে রাখো, পাশে কয়েন রাখো, ছবি তোলো।',
    doorok: 'ঠিক জিনিস এসেছে', doorbad: 'ভুল জিনিস এসেছে। ফেরত দাও।',
    k_auto: 'নিজে থেকে', k_top: 'টি-শার্ট / কুর্তা', k_bottom: 'শর্টস / প্যান্ট', k_socks: 'মোজা', k_flat: 'অন্য কিছু', k_rect: 'আয়তাকার', coinok: 'দ্বিতীয় কয়েনও মিলছে', frames: 'ফ্রেম', thick: 'মোটা জিনিস? উপর থেকে আরেকটা ছবি', arbtn: 'AR দিয়ে নিশ্চিত করো', or_n_h: 'পুরো অভিজ্ঞতা, ফ্রি', or_n_p: 'এক টাচে OpenRouter দিয়ে লগইন করো: AI যাচাই তোমার নিজের ফ্রি অ্যাকাউন্টে চলবে, কোনো key দিতে হবে না।', or_n_go: 'OpenRouter দিয়ে লগইন', or_n_x: 'পরে', ar_denied: 'AR শুরু হয়নি: অনুমতি মেলেনি', ar_denied_how: 'কয়েনের মাপ ঠিক আছে। AR-এর জন্য: Chrome-এ এই সাইটকে ক্যামেরার অনুমতি দাও, আর Play Store থেকে "Google Play Services for AR" আপডেট করো। তারপর আবার চাপো।', ar_fail: 'এই ফোনে AR চলল না', ar_fail_how: 'কয়েনের মাপ ঠিক আছে, AR শুধু দ্বিতীয় যাচাই।', topview: 'উপর থেকে দেখো', topcap: 'উপর থেকে সোজা করে দেখা (পারস্পেক্টিভ ঠিক করা), গ্রিড = 1 cm:', ag_or_in: 'OpenRouter দিয়ে লগইন (ফ্রি মডেল, key লাগবে না)', ag_or_out: 'OpenRouter থেকে লগআউট', ag_or_ok: 'OpenRouter-এ যুক্ত: ফ্রি মডেল চালু', ag_or_bye: 'OpenRouter থেকে লগআউট হয়েছে', ag_via_openrouter: 'তোমার OpenRouter অ্যাকাউন্টে চলছে (ফ্রি মডেল)।', ag_look: 'দেখা', ag_measure: 'মাপা', ag_check: 'যাচাই', ag_fix: 'আবার মাপা', ag_calls: 'কল', ag_unsure: 'এজেন্ট নিশ্চিত নয়: লাইনটা নিজে দেখো', ag_replay: 'রেকর্ড করা আসল Gemini উত্তর', ag_via_own: 'তোমার key দিয়ে চলছে।', ag_via_shared: 'CoinPeel-এর ডেমো key দিয়ে চলছে (সীমিত)। নিজের key দিলে সীমা নেই।', ag_via_replay: 'key নেই: স্যাম্পল ছবিতে আসল রেকর্ড করা Gemini উত্তর আবার চলে। লাইভের জন্য ফ্রি key দাও।', ag: 'এজেন্ট', ag_title: 'এজেন্ট মোড', ag_on: 'এজেন্ট চালু', ag_key: 'Gemini API key', ag_note: 'প্রতিটি ছবির ছোট কপি Google Gemini-তে যায়। ফ্রি key-তে চলে। key শুধু এই ফোনে থাকে।', ag_get: 'ফ্রি key বানাও', ag_save: 'সেভ', ag_checking: 'এজেন্ট ছবি দেখছে…', ag_fixed: 'এজেন্ট ঠিক করেছে', ag_ok: 'এজেন্টও একমত', ag_off: 'এজেন্ট চলেনি, ফোনের মাপ', ag_coin: 'কয়েন', ag_outline: 'লাইন', ag_type: 'জিনিসের ধরন', ag_our_fail: 'যে ছবি ফোন পড়তে পারেনি', ag_spread: 'হাতা / পা ছড়িয়ে পাতো', ag_model: 'মডেল', ag_fast: 'দ্রুত: Gemini 3.1 Flash-Lite', ag_haiku: 'ব্যাকআপ: Claude Haiku 5.5', ag_precise: 'নিখুঁত: Gemini Robotics-ER 2 (preview)', arwhy: 'এই ফোন নিজেও মাপতে পারে। কয়েন আর AR মিলে আরও নিখুঁত মাপ দেয়।', arfused: 'AR + কয়েন', ar_c1: 'এক বগলের সেলাইয়ে তাক করো, চিহ্ন চাপো', ar_c2: 'এবার অন্য বগল', ar_l1: 'কলারের পাশে কাঁধে তাক করো', ar_l2: 'এবার নিচের কিনারা', ar_w1: 'কোমরবন্ধের এক প্রান্ত', ar_w2: 'কোমরবন্ধের অন্য প্রান্ত', ar_t1: 'কোমরবন্ধের উপরের কিনারা', ar_t2: 'এবার পায়ের নিচের কিনারা', arclose: 'বন্ধ', armark: 'চিহ্ন', ar_a1: 'লম্বার এক প্রান্তে তাক করো, চিহ্ন চাপো', ar_a2: 'এবার অন্য প্রান্ত', ar_b1: 'চওড়ার এক দিক', ar_b2: 'অন্য দিক', len: 'লম্বা', wid: 'চওড়া', aragree: 'AR-ও কয়েনের সাথে মিলছে', ardis: 'AR আর কয়েন মিলছে না: আবার ছবি তোলো', height: 'উচ্চতা', learned: 'এই জায়গায় তুমি প্রায়ই লাইন ঠিক করো। বাক্সটা দেখে নাও।', coinwrong: 'কয়েন যাচাই করো', k_round: 'গোল', adjust: 'নিজে ঠিক করো', adjusting: 'বাক্সের কোণ টেনে জিনিসে আনো, বৃত্ত কয়েনের উপর রাখো', markit: 'বাক্স জিনিসের চারপাশে টানো আর বৃত্ত কয়েনের উপর রাখো', done: 'হয়ে গেছে', diam: 'ব্যাস', checkol: 'লাইনটা দেখো। ভুল হলে নিজে ঠিক করো।', marked: 'তুমি চিহ্ন দিয়েছ', retake: 'আবার ছবি তোলো', camera: 'ছবি তোলো', tapcoin: 'ছবিতে কয়েনের উপর টাচ করো', m_chest: 'বুক', m_foot: 'পা (গোড়ালি থেকে আঙুল)', m_cuff: 'উপরের অংশ', m_length: 'লম্বা', m_waist: 'কোমর', m_leg: 'পায়ের মুখ', m_along: 'পুরো লম্বা', m_width: 'চওড়া', m_span: 'ছড়ানো', aslaid: 'cm, যেমন পাতা (হাতা ছড়াও)', camRetry: 'ক্যামেরা খোলেনি। আবার ছবি তোলো চাপো, ফোনের ক্যামেরা খুলবে।', gallery: 'গ্যালারি', speak: 'বলো', check: 'যাচাই', fixall: 'সব ঠিক করো', publish: 'বিক্রি', next: 'এগিয়ে',
    measured: 'মাপ', said: 'তুমি বললে', found: 'ছবিতে', try: 'দেখাও', listening: 'শুনছি…', level: 'সোজা আছে, ছবি তোলা হচ্ছে', photocheck: 'ছবি যাচাই', almost: 'আরেকটু সোজা ধরো',
  },
};

let lang = 'en', voiceOn = false; // English by default; Hindi and Bengali one tap away
try { lang = localStorage.getItem('cp_lang2') || 'en'; voiceOn = localStorage.getItem('cp_voice2') === '1'; } catch (_) { /* storage off */ }
export const getLang = () => lang;
export const t = (k) => T[lang][k] ?? T.en[k] ?? k;
export function setLang(l) { lang = l; try { localStorage.setItem('cp_lang2', l); } catch (_) { /* fine */ } document.documentElement.lang = l; }
export function setVoice(on) { voiceOn = on; try { localStorage.setItem('cp_voice2', on ? '1' : '0'); } catch (_) { /* fine */ } if (!on) speechSynthesis?.cancel(); }
export const voiceEnabled = () => voiceOn;

// Spoken guidance: the browser's own text-to-speech in the seller's language (free, offline on most phones).
// It sounded robotic for two reasons: the first call ran before the voice list loaded (so the engine's fallback voice
// spoke), and it read symbols literally ("16 times 9.5 c m"). Now: the most natural installed voice for the language is
// picked once the list is ready (neural/online/Google voices first), and numbers are said the way a person says them.
const NATURAL = /natural|neural|online|enhanced|premium|google|siri|wavenet/i, ROBOTIC = /espeak|compact|desktop|default/i;
let voices = [];
const loadVoices = () => { try { voices = speechSynthesis.getVoices() || []; } catch (_) { voices = []; } };
if (typeof speechSynthesis !== 'undefined') { loadVoices(); try { speechSynthesis.addEventListener('voiceschanged', loadVoices); } catch (_) { /* old browser */ } }
export function bestVoice(list, want) {
  const two = want.slice(0, 2), score = (v) => { const l = (v.lang || '').replace('_', '-');
    return (l === want ? 4 : l.startsWith(two) ? 2 : -99) + (NATURAL.test(v.name) ? 3 : 0) - (ROBOTIC.test(v.name) ? 2 : 0) + (v.localService === false ? 1 : 0) + (/female|neerja|swara|heera|kalpana|tanishaa|google/i.test(v.name) ? 0.5 : 0); };
  let best = null, bs = -1; for (const v of list) { const s = score(v); if (s > bs) { bs = s; best = v; } } return bs > 0 ? best : null;
}
const UNIT = { en: [' by ', ' centimetres', 'plus or minus '], hi: [' बाय ', ' सेंटीमीटर', 'लगभग '], bn: [' বাই ', ' সেন্টিমিটার', 'প্রায় '] };
export function speakable(text, l = lang) {
  const [by, cm, pm] = UNIT[l] || UNIT.en;
  return String(text).replace(/\s*[×x]\s*(?=\d)/g, by).replace(/(\d)\s*cm\b/g, `$1${cm}`).replace(/±\s*/g, pm).replace(/\s*·\s*/g, '. ').replace(/[“”"]/g, '').replace(/\s{2,}/g, ' ').trim();
}
export function say(text, force) {
  if ((!voiceOn && !force) || !('speechSynthesis' in window)) return;
  if (!voices.length) loadVoices();
  const u = new SpeechSynthesisUtterance(speakable(text)); u.lang = LANGS[lang].speech; u.rate = 1; u.pitch = 1;
  const v = bestVoice(voices, LANGS[lang].speech); if (v) { u.voice = v; u.lang = v.lang; }
  speechSynthesis.cancel();
  // Chrome drops an utterance queued in the same tick as cancel(); a short gap fixes the clipped first word
  setTimeout(() => speechSynthesis.speak(u), 60);
}

// Sound cues: rising chime = good, two soft knocks = fix, low buzz = stop. Meaning without words.
let ac = null;
export function cue(kind) {
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    const now = ac.currentTime, notes = kind === 'ok' ? [660, 880, 1320] : kind === 'warn' ? [520, 520] : [196, 147];
    notes.forEach((f, i) => {
      const o = ac.createOscillator(), g = ac.createGain(); o.type = kind === 'bad' ? 'sawtooth' : 'sine'; o.frequency.value = f;
      const t0 = now + i * (kind === 'ok' ? 0.11 : 0.18); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(kind === 'bad' ? 0.07 : 0.16, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
      o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + 0.4);
    });
    navigator.vibrate?.(kind === 'ok' ? 30 : kind === 'warn' ? [40, 60, 40] : [120, 60, 120]);
  } catch (_) { /* audio blocked until first tap: fine */ }
}

// Pictograms (stroke icons, 48px grid). One meaning each; reused in steps, rows and buttons.
const P = {
  photo: '<rect x="6" y="13" width="36" height="27" rx="5"/><path d="M17 13l3-5h8l3 5"/><circle cx="24" cy="26" r="7"/>',
  coin: '<circle cx="24" cy="24" r="16"/><circle cx="24" cy="24" r="10" class="f"/><path d="M20 20h8M20 24h8M24 24c0 4-4 5-4 5l6 4"/>',
  mic: '<rect x="18" y="6" width="12" height="22" rx="6" class="f"/><path d="M11 23a13 13 0 0026 0M24 36v6M17 42h14"/>',
  check: '<circle cx="21" cy="21" r="13"/><path d="M31 31l10 10"/><path d="M15 21l4 4 8-8"/>',
  tag: '<path d="M6 24V8h16l20 20-14 14z"/><circle cx="14" cy="16" r="3" class="f"/>',
  ruler: '<rect x="4" y="16" width="40" height="16" rx="3"/><path d="M11 16v6M18 16v9M25 16v6M32 16v9M39 16v6"/>',
  fabric: '<path d="M8 10c6 4 10-4 16 0s10-4 16 0v28c-6-4-10 4-16 0s-10 4-16 0z"/><path d="M8 20c6 4 10-4 16 0s10-4 16 0M8 30c6 4 10-4 16 0s10-4 16 0"/>',
  palette: '<path d="M24 6a18 18 0 100 36c3 0 3-3 2-5s0-5 4-5h6a6 6 0 006-6C42 14 34 6 24 6z"/><circle cx="15" cy="20" r="2.5" class="f"/><circle cx="22" cy="13" r="2.5" class="f"/><circle cx="31" cy="15" r="2.5" class="f"/>',
  rupee: '<path d="M14 8h22M14 17h22M14 8h6a9 9 0 010 18h-6l16 16"/>',
  shirt: '<path d="M17 6l-11 7 4 8 5-3v24h18V18l5 3 4-8-11-7c-1 4-4 6-7 6s-6-2-7-6z"/>',
  door: '<rect x="10" y="4" width="24" height="40" rx="2"/><circle cx="29" cy="25" r="2" class="f"/><rect x="28" y="30" width="16" height="14" rx="2" class="f"/>',
  item: '<rect x="8" y="8" width="32" height="32" rx="6"/><path d="M8 18h32"/>',
  sound: '<path d="M8 19h7l10-8v26l-10-8H8z" class="f"/><path d="M31 18a9 9 0 010 12M35 13a16 16 0 010 22"/>',
  mute: '<path d="M8 19h7l10-8v26l-10-8H8z" class="f"/><path d="M32 19l10 10M42 19L32 29"/>',
  adjust: '<path d="M8 16V8h8M40 16V8h-8M8 32v8h8M40 32v8h-8"/><circle cx="24" cy="24" r="5"/>',
  wand: '<path d="M8 40L30 18"/><path d="M34 6v6M31 9h6M40 16v4M38 18h4M26 6v3M24.5 7.5h3"/>',
  seal: '<circle cx="24" cy="22" r="14"/><path d="M17 22l5 5 9-10"/><path d="M16 33l-3 11 11-5 11 5-3-11"/>',
  retake: '<path d="M10 24a14 14 0 1 0 4-10"/><path d="M8 8v8h8"/>',
  next: '<path d="M10 24h28M28 14l10 10-10 10"/>',
  play: '<path d="M16 10l22 14-22 14z" class="f"/>',
  down: '<path d="M24 8v22M14 22l10 10 10-10M10 40h28"/>',
  send: '<path d="M6 24L42 7l-9 34-9-13z" class="f"/><path d="M24 28L42 7"/>',
};
export const icon = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 48 48" aria-hidden="true">${P[name] || ''}</svg>`;

// Big traffic-light verdict: colour + glyph + spoken sentence. No reading needed.
export function verdictHTML(level, text, sub) {
  const g = level === 'ok' ? '<path d="M14 25l7 7 14-15"/>' : level === 'warn' ? '<path d="M24 12v14M24 34v1"/>' : '<path d="M15 15l18 18M33 15L15 33"/>';
  return `<div class="verdict ${level} stampin" role="status"><svg viewBox="0 0 48 48" aria-hidden="true">${g}</svg><div><b>${text}</b>${sub ? `<span>${sub}</span>` : ''}</div></div>`;
}

// Motion helpers. Everything checks the phone's "reduce motion" setting first.
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// Roll a number up to its value (tabular digits, so nothing shifts). Text that is not a plain number is left alone.
export function countUp(el, ms = 520) {
  const txt = el.textContent, m = txt.match(/^(\D*)(\d+(?:\.\d+)?)(.*)$/s);
  if (!m || calm()) return;
  const end = +m[2], dp = (m[2].split('.')[1] || '').length, t0 = performance.now();
  const step = (now) => { const k = Math.min(1, (now - t0) / ms), e = 1 - (1 - k) ** 3; el.textContent = m[1] + (end * e).toFixed(dp) + m[3]; if (k < 1) requestAnimationFrame(step); else el.textContent = txt; };
  requestAnimationFrame(step);
}
// Restart a CSS animation class on an element.
export function replay(el, cls = 'go') { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
