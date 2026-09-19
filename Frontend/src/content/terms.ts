// Terms & Conditions shown at registration.
//
// The text lives here rather than in the locale JSON files because those use flat
// English-sentence-as-key entries, which suits short UI labels but not multi-paragraph
// legal clauses. The modal picks a document from here using the active language and the
// role selected on the register form.
//
// NOTE: the Sinhala and Tamil versions have not been reviewed by a translator or a
// lawyer. Have both checked before any real commercial use.

export type TermsSection = { heading: string; clauses: string[] };

export type TermsDoc = {
  title: string;
  updated: string;
  intro: string;
  sections: TermsSection[];
};

export type TermsRole = 'Farmer' | 'Customer';
export type TermsLang = 'en' | 'si' | 'ta';

const LAST_UPDATED = '19 September 2026';

// ==========================================
// ENGLISH
// ==========================================

const EN_SHARED: TermsSection = {
  heading: 'General Terms (all users)',
  clauses: [
    'Account approval — Registering does not create an active account. Every new account stays pending until a system administrator approves it, and the farm may refuse or withdraw approval at any time without giving a reason.',
    'Accurate information — You confirm that the name, email address and phone number you provide are true and belong to you. Accounts created with false details may be suspended.',
    'Account security — You are responsible for your password and for everything done under your account. Do not share your login details. Report any suspected misuse to the farm immediately.',
    'Acceptable use — Do not upload false, offensive or unlawful content, attempt to access another user’s data, or interfere with the operation of the system.',
    'Your data — The farm stores your name, contact details and your activity in the system (orders, payments, tasks and uploaded images) in order to operate the platform. Your data is not sold. It may be shared with the payment gateway where this is needed to process a payment.',
    'AI features — Crop disease detection, chatbot replies and analytics are automated aids and can be wrong. They are guidance only and are not professional agricultural advice. Always confirm important decisions with a farm officer.',
    'Availability — The system is provided "as is". The farm does not guarantee uninterrupted service and is not liable for any loss caused by downtime, data errors or third-party services.',
    'Changes to these terms — These terms may be updated from time to time. Continuing to use the system after an update means you accept the revised terms.',
    'Termination — The farm may suspend or delete any account that breaches these terms.',
  ],
};

const EN_CUSTOMER: TermsSection = {
  heading: 'Customer Terms',
  clauses: [
    'Placing an order — An order is a request to buy. It is confirmed only once the farm accepts it. Product availability and price are not guaranteed until that point.',
    'Advance payment — 25%, NON-REFUNDABLE — Every marketplace order requires an advance of 25% of the order total, paid at checkout through the PayHere gateway. This advance is non-refundable under all circumstances, including where you change your mind, where you fail to collect the goods, or where the farm manager cancels the order. By placing an order you accept that the advance is forfeited if the order does not complete.',
    'Remaining balance — The remaining 75% is payable to the farm at collection or delivery, as instructed by the farm.',
    'Cancellation by the farm — The farm manager may cancel your order at any time, including after the advance has been paid — for example if stock is unavailable, if you do not collect the goods within the agreed time, or if the order cannot be fulfilled for any other reason. You will be notified by email. The 25% advance is not returned.',
    'Cancellation by you — Once the advance is paid, you cannot cancel an order for a refund. You may contact the farm to discuss alternatives, but any adjustment is at the farm’s sole discretion.',
    'Collection and freshness — Farm produce is perishable. You must inspect the goods at the time of collection. Complaints about quality raised after collection cannot be accepted.',
    'Pricing — Prices are shown in Sri Lankan Rupees (LKR) and include the charges displayed at checkout. Obvious pricing errors may be corrected before an order is confirmed.',
    'Payments — Payments are handled by PayHere. The farm does not store your card details. Payment gateway fees are not refundable.',
  ],
};

const EN_FARMER: TermsSection = {
  heading: 'Farmer Terms',
  clauses: [
    'Role and approval — A Farmer account gives you access to the task, crop, livestock and product modules under the supervision of a farm manager. Access is granted only after administrator approval and may be changed or withdrawn at any time.',
    'Product listings — Products you submit to the marketplace are not published until a farm manager approves them. A manager may reject or remove any listing.',
    'Accuracy of listings — You are responsible for the accuracy of the product name, quantity, unit, price, harvest date and images you enter. Listings must describe real, available stock.',
    'Record keeping — Crop updates, livestock records, feeding schedules, production records and attendance you enter must be true and must be entered on time. These records are used for payroll, planning and customer-facing information.',
    'Attendance and salary — Salary and attendance are calculated from the records held in the system. Falsifying attendance or production data is grounds for suspension and may be treated as misconduct.',
    'Quality and food safety — You must follow the farm’s instructions on pesticides, feed, hygiene and harvest handling. Do not list goods that you know to be unfit.',
    'Fulfilment — Once a manager assigns you an order or a task, you must prepare the goods as instructed and on schedule. Repeated failure to fulfil may result in loss of access.',
    'Ownership of records — Data you enter into the system, including records, images and listings, belongs to the farm and may be used for its operations, reporting and customer information.',
    'Confidentiality — Do not disclose customer details, pricing strategy or internal farm data to anyone outside the farm.',
  ],
};

// ==========================================
// SINHALA
// ==========================================

const SI_SHARED: TermsSection = {
  heading: 'පොදු කොන්දේසි (සියලුම පරිශීලකයින්)',
  clauses: [
    'ගිණුම් අනුමැතිය — ලියාපදිංචි වීමෙන් ක්‍රියාකාරී ගිණුමක් නොනිර්මාණය වේ. සෑම නව ගිණුමක්ම පද්ධති පරිපාලකයෙකු විසින් අනුමත කරන තෙක් "පොරොත්තුවෙන්" පවතී. ගොවිපොළට ඕනෑම අවස්ථාවක හේතුවක් නොදක්වා අනුමැතිය ප්‍රතික්ෂේප කිරීමට හෝ ඉවත් කිරීමට හැකිය.',
    'නිවැරදි තොරතුරු — ඔබ ලබා දෙන නම, විද්‍යුත් තැපැල් ලිපිනය සහ දුරකථන අංකය සත්‍ය බවත් ඔබට අයත් බවත් ඔබ තහවුරු කරයි. වැරදි තොරතුරු සහිත ගිණුම් අත්හිටුවිය හැක.',
    'ගිණුමේ ආරක්ෂාව — ඔබේ මුරපදය සහ ඔබේ ගිණුම යටතේ සිදුවන සියල්ල සඳහා ඔබ වගකිව යුතුය. ඔබේ පිවිසුම් තොරතුරු බෙදා නොගන්න. වැරදි භාවිතයක් සැක කරන්නේ නම් වහාම ගොවිපොළට දන්වන්න.',
    'පිළිගත හැකි භාවිතය — අසත්‍ය, අපහාසාත්මක හෝ නීති විරෝධී අන්තර්ගතයන් උඩුගත නොකරන්න, වෙනත් පරිශීලකයෙකුගේ දත්ත වෙත පිවිසීමට උත්සාහ නොකරන්න, පද්ධතියේ ක්‍රියාකාරිත්වයට බාධා නොකරන්න.',
    'ඔබේ දත්ත — පද්ධතිය පවත්වාගෙන යාම සඳහා ගොවිපොළ ඔබේ නම, සම්බන්ධතා තොරතුරු සහ පද්ධතියේ ඔබේ ක්‍රියාකාරකම් (ඇණවුම්, ගෙවීම්, කාර්යයන් සහ උඩුගත කළ ඡායාරූප) ගබඩා කරයි. ඔබේ දත්ත විකුණනු නොලැබේ. ගෙවීමක් සැකසීම සඳහා අවශ්‍ය විට ගෙවීම් ද්වාරය සමඟ බෙදා ගත හැක.',
    'AI විශේෂාංග — බෝග රෝග හඳුනාගැනීම, චැට්බොට් පිළිතුරු සහ විශ්ලේෂණ ස්වයංක්‍රීය සහායකයන් වන අතර වැරදි විය හැක. ඒවා මඟ පෙන්වීමක් පමණක් වන අතර වෘත්තීය කෘෂිකාර්මික උපදෙස් නොවේ. වැදගත් තීරණ සැමවිටම ගොවිපොළ නිලධාරියෙකු සමඟ තහවුරු කරගන්න.',
    'ලබාගත හැකි බව — පද්ධතිය "ඇති පරිදි" සපයනු ලැබේ. ගොවිපොළ බාධාවකින් තොර සේවාවක් සහතික නොකරන අතර සේවා අක්‍රීය වීම, දත්ත දෝෂ හෝ තෙවන පාර්ශ්ව සේවා නිසා ඇතිවන අලාභයක් සඳහා වගකිව යුතු නොවේ.',
    'කොන්දේසි වෙනස් කිරීම — මෙම කොන්දේසි වරින් වර යාවත්කාලීන කළ හැක. යාවත්කාලීන කිරීමෙන් පසු පද්ධතිය දිගටම භාවිතා කිරීමෙන් ඔබ සංශෝධිත කොන්දේසි පිළිගන්නා බව අදහස් වේ.',
    'අවසන් කිරීම — මෙම කොන්දේසි උල්ලංඝනය කරන ඕනෑම ගිණුමක් ගොවිපොළට අත්හිටුවීමට හෝ මකා දැමීමට හැකිය.',
  ],
};

const SI_CUSTOMER: TermsSection = {
  heading: 'පාරිභෝගික කොන්දේසි',
  clauses: [
    'ඇණවුමක් කිරීම — ඇණවුමක් යනු මිලදී ගැනීමේ ඉල්ලීමකි. ගොවිපොළ එය පිළිගත් පසුව පමණක් එය තහවුරු වේ. එතෙක් නිෂ්පාදන ලබාගත හැකි බව සහ මිල සහතික නොවේ.',
    'අත්තිකාරම් ගෙවීම — 25%, ආපසු නොගෙවනු ලැබේ — සෑම වෙළඳපොළ ඇණවුමක් සඳහාම ඇණවුමේ මුළු වටිනාකමින් 25% ක අත්තිකාරමක් PayHere ද්වාරය හරහා ගෙවිය යුතුය. මෙම අත්තිකාරම සියලුම අවස්ථාවන්හිදී ආපසු නොගෙවනු ලැබේ — ඔබ ඔබේ අදහස වෙනස් කළත්, භාණ්ඩ ලබා නොගත්තත්, ගොවිපොළ කළමනාකරු ඇණවුම අවලංගු කළත් ය. ඇණවුමක් කිරීමෙන්, ඇණවුම සම්පූර්ණ නොවුවහොත් අත්තිකාරම අහිමි වන බව ඔබ පිළිගනී.',
    'ඉතිරි මුදල — ඉතිරි 75% ගොවිපොළේ උපදෙස් පරිදි භාණ්ඩ ලබාගැනීමේදී හෝ බෙදාහැරීමේදී ගෙවිය යුතුය.',
    'ගොවිපොළ විසින් අවලංගු කිරීම — ගොවිපොළ කළමනාකරුට ඕනෑම අවස්ථාවක ඔබේ ඇණවුම අවලංගු කළ හැකිය — අත්තිකාරම ගෙවීමෙන් පසුව පවා. උදාහරණයක් ලෙස තොග නොමැති විට, එකඟ වූ කාලය තුළ ඔබ භාණ්ඩ ලබා නොගත් විට, හෝ වෙනත් හේතුවක් නිසා ඇණවුම ඉටු කළ නොහැකි විට. ඔබට විද්‍යුත් තැපෑලෙන් දැනුම් දෙනු ලැබේ. 25% අත්තිකාරම ආපසු නොදෙනු ලැබේ.',
    'ඔබ විසින් අවලංගු කිරීම — අත්තිකාරම ගෙවූ පසු, මුදල් ආපසු ලබාගැනීම සඳහා ඔබට ඇණවුමක් අවලංගු කළ නොහැක. විකල්ප ගැන සාකච්ඡා කිරීමට ගොවිපොළ අමතන්න, නමුත් ඕනෑම ගැලපීමක් ගොවිපොළේ තනි අභිමතය පරිදි වේ.',
    'භාණ්ඩ ලබාගැනීම සහ නැවුම්බව — ගොවිපොළ නිෂ්පාදන ඉක්මනින් නරක් වන ඒවා වේ. ලබාගැනීමේ අවස්ථාවේදී ඔබ භාණ්ඩ පරීක්ෂා කළ යුතුය. ලබාගැනීමෙන් පසු ගුණාත්මකභාවය පිළිබඳ පැමිණිලි පිළිගත නොහැක.',
    'මිල ගණන් — මිල ශ්‍රී ලංකා රුපියල් (LKR) වලින් දැක්වෙන අතර ගෙවීමේදී පෙන්වන ගාස්තු ඇතුළත් වේ. පැහැදිලි මිල දෝෂ ඇණවුම තහවුරු කිරීමට පෙර නිවැරදි කළ හැක.',
    'ගෙවීම් — ගෙවීම් PayHere විසින් හසුරුවනු ලැබේ. ගොවිපොළ ඔබේ කාඩ්පත් තොරතුරු ගබඩා නොකරයි. ගෙවීම් ද්වාර ගාස්තු ආපසු නොගෙවනු ලැබේ.',
  ],
};

const SI_FARMER: TermsSection = {
  heading: 'ගොවි කොන්දේසි',
  clauses: [
    'භූමිකාව සහ අනුමැතිය — ගොවි ගිණුමක් මඟින් ගොවිපොළ කළමනාකරුගේ අධීක්ෂණය යටතේ කාර්ය, බෝග, පශු සම්පත් සහ නිෂ්පාදන මොඩියුල වෙත ප්‍රවේශය ලබා දේ. පරිපාලක අනුමැතියෙන් පසුව පමණක් ප්‍රවේශය ලබා දෙන අතර ඕනෑම අවස්ථාවක එය වෙනස් කිරීමට හෝ ඉවත් කිරීමට හැකිය.',
    'නිෂ්පාදන ලැයිස්තුගත කිරීම — ඔබ වෙළඳපොළට ඉදිරිපත් කරන නිෂ්පාදන ගොවිපොළ කළමනාකරුවෙකු අනුමත කරන තෙක් ප්‍රකාශයට පත් නොවේ. කළමනාකරුවෙකුට ඕනෑම ලැයිස්තුවක් ප්‍රතික්ෂේප කිරීමට හෝ ඉවත් කිරීමට හැකිය.',
    'ලැයිස්තුවල නිරවද්‍යතාවය — ඔබ ඇතුළත් කරන නිෂ්පාදන නම, ප්‍රමාණය, ඒකකය, මිල, අස්වනු දිනය සහ ඡායාරූප නිවැරදි බව සඳහා ඔබ වගකිව යුතුය. ලැයිස්තු සැබෑ, ලබාගත හැකි තොග විස්තර කළ යුතුය.',
    'වාර්තා තබා ගැනීම — ඔබ ඇතුළත් කරන බෝග යාවත්කාලීන, පශු සම්පත් වාර්තා, පෝෂණ කාලසටහන්, නිෂ්පාදන වාර්තා සහ පැමිණීම සත්‍ය විය යුතු අතර නියමිත වේලාවට ඇතුළත් කළ යුතුය. මෙම වාර්තා වැටුප්, සැලසුම් සහ පාරිභෝගික තොරතුරු සඳහා භාවිතා වේ.',
    'පැමිණීම සහ වැටුප — වැටුප් සහ පැමිණීම පද්ධතියේ ඇති වාර්තා අනුව ගණනය කෙරේ. පැමිණීම හෝ නිෂ්පාදන දත්ත ව්‍යාජ ලෙස සකස් කිරීම අත්හිටුවීමට හේතුවක් වන අතර වැරදි හැසිරීමක් ලෙස සැලකිය හැක.',
    'ගුණාත්මකභාවය සහ ආහාර සුරක්ෂිතතාව — කෘමිනාශක, ආහාර, සනීපාරක්ෂාව සහ අස්වනු හැසිරවීම පිළිබඳ ගොවිපොළේ උපදෙස් ඔබ අනුගමනය කළ යුතුය. නුසුදුසු බව ඔබ දන්නා භාණ්ඩ ලැයිස්තුගත නොකරන්න.',
    'ඉටු කිරීම — කළමනාකරුවෙකු ඔබට ඇණවුමක් හෝ කාර්යයක් පවරා දුන් පසු, උපදෙස් පරිදි සහ නියමිත වේලාවට භාණ්ඩ සකස් කළ යුතුය. නැවත නැවතත් ඉටු කිරීමට අපොහොසත් වීම ප්‍රවේශය අහිමි වීමට හේතු විය හැක.',
    'වාර්තාවල හිමිකාරිත්වය — ඔබ පද්ධතියට ඇතුළත් කරන දත්ත, වාර්තා, ඡායාරූප සහ ලැයිස්තු ඇතුළුව, ගොවිපොළට අයත් වන අතර එහි මෙහෙයුම්, වාර්තාකරණය සහ පාරිභෝගික තොරතුරු සඳහා භාවිතා කළ හැක.',
    'රහස්‍යභාවය — පාරිභෝගික තොරතුරු, මිල ගණන් උපාය මාර්ග හෝ අභ්‍යන්තර ගොවිපොළ දත්ත ගොවිපොළෙන් පිටත කිසිවෙකුට හෙළි නොකරන්න.',
  ],
};

// ==========================================
// TAMIL
// ==========================================

const TA_SHARED: TermsSection = {
  heading: 'பொதுவான நிபந்தனைகள் (அனைத்து பயனர்களுக்கும்)',
  clauses: [
    'கணக்கு அனுமதி — பதிவு செய்வதால் செயலில் உள்ள கணக்கு உருவாகாது. ஒவ்வொரு புதிய கணக்கும் கணினி நிர்வாகி அங்கீகரிக்கும் வரை "நிலுவையில்" இருக்கும். பண்ணை எந்த நேரத்திலும் காரணம் கூறாமல் அனுமதியை மறுக்கவோ திரும்பப் பெறவோ செய்யலாம்.',
    'துல்லியமான தகவல் — நீங்கள் வழங்கும் பெயர், மின்னஞ்சல் முகவரி மற்றும் தொலைபேசி எண் உண்மையானவை என்பதையும் உங்களுக்கு சொந்தமானவை என்பதையும் உறுதிப்படுத்துகிறீர்கள். தவறான விவரங்களுடன் உருவாக்கப்பட்ட கணக்குகள் இடைநிறுத்தப்படலாம்.',
    'கணக்குப் பாதுகாப்பு — உங்கள் கடவுச்சொல்லுக்கும், உங்கள் கணக்கின் கீழ் செய்யப்படும் அனைத்திற்கும் நீங்களே பொறுப்பு. உங்கள் உள்நுழைவு விவரங்களைப் பகிர வேண்டாம். தவறான பயன்பாடு சந்தேகிக்கப்பட்டால் உடனடியாக பண்ணைக்குத் தெரிவிக்கவும்.',
    'ஏற்றுக்கொள்ளத்தக்க பயன்பாடு — தவறான, அவமதிப்பான அல்லது சட்டவிரோதமான உள்ளடக்கத்தைப் பதிவேற்ற வேண்டாம், மற்றொரு பயனரின் தரவை அணுக முயற்சிக்க வேண்டாம், கணினியின் செயல்பாட்டில் தலையிட வேண்டாம்.',
    'உங்கள் தரவு — தளத்தை இயக்குவதற்காக பண்ணை உங்கள் பெயர், தொடர்பு விவரங்கள் மற்றும் கணினியில் உங்கள் செயல்பாடுகளை (ஆர்டர்கள், கட்டணங்கள், பணிகள் மற்றும் பதிவேற்றப்பட்ட படங்கள்) சேமிக்கிறது. உங்கள் தரவு விற்கப்படாது. கட்டணத்தைச் செயலாக்கத் தேவைப்படும்போது கட்டண நுழைவாயிலுடன் பகிரப்படலாம்.',
    'AI அம்சங்கள் — பயிர் நோய் கண்டறிதல், அரட்டைப் பதில்கள் மற்றும் பகுப்பாய்வு ஆகியவை தானியங்கி உதவிகள், அவை தவறாக இருக்கலாம். அவை வழிகாட்டுதல் மட்டுமே, தொழில்முறை வேளாண் ஆலோசனை அல்ல. முக்கியமான முடிவுகளை எப்போதும் பண்ணை அதிகாரியுடன் உறுதிப்படுத்தவும்.',
    'கிடைக்கும் தன்மை — கணினி "உள்ளபடி" வழங்கப்படுகிறது. தடையற்ற சேவைக்கு பண்ணை உத்தரவாதம் அளிக்காது, மேலும் சேவை நிறுத்தம், தரவுப் பிழைகள் அல்லது மூன்றாம் தரப்பு சேவைகளால் ஏற்படும் இழப்பிற்குப் பொறுப்பேற்காது.',
    'நிபந்தனை மாற்றங்கள் — இந்த நிபந்தனைகள் அவ்வப்போது புதுப்பிக்கப்படலாம். புதுப்பிப்பிற்குப் பிறகு கணினியைத் தொடர்ந்து பயன்படுத்துவது திருத்தப்பட்ட நிபந்தனைகளை நீங்கள் ஏற்றுக்கொள்வதைக் குறிக்கிறது.',
    'நிறுத்தம் — இந்த நிபந்தனைகளை மீறும் எந்தக் கணக்கையும் பண்ணை இடைநிறுத்தலாம் அல்லது நீக்கலாம்.',
  ],
};

const TA_CUSTOMER: TermsSection = {
  heading: 'வாடிக்கையாளர் நிபந்தனைகள்',
  clauses: [
    'ஆர்டர் செய்தல் — ஒரு ஆர்டர் என்பது வாங்குவதற்கான கோரிக்கை. பண்ணை அதை ஏற்றுக்கொண்ட பிறகுதான் அது உறுதி செய்யப்படும். அதுவரை பொருள் கிடைக்கும் தன்மையும் விலையும் உத்தரவாதம் அளிக்கப்படாது.',
    'முன்பணம் — 25%, திரும்பத் தரப்படாது — ஒவ்வொரு சந்தை ஆர்டருக்கும் மொத்தத் தொகையில் 25% முன்பணம் PayHere நுழைவாயில் வழியாகச் செலுத்தப்பட வேண்டும். இந்த முன்பணம் எல்லா சூழ்நிலைகளிலும் திரும்பத் தரப்படாது — நீங்கள் உங்கள் முடிவை மாற்றினாலும், பொருட்களைப் பெறத் தவறினாலும், பண்ணை மேலாளர் ஆர்டரை ரத்து செய்தாலும் சரி. ஆர்டர் செய்வதன் மூலம், ஆர்டர் முடிவடையாவிட்டால் முன்பணம் இழக்கப்படும் என்பதை நீங்கள் ஏற்றுக்கொள்கிறீர்கள்.',
    'மீதித் தொகை — மீதமுள்ள 75% பண்ணையின் அறிவுறுத்தலின்படி பொருட்களைப் பெறும்போது அல்லது விநியோகத்தின்போது செலுத்தப்பட வேண்டும்.',
    'பண்ணையால் ரத்து செய்தல் — பண்ணை மேலாளர் எந்த நேரத்திலும் உங்கள் ஆர்டரை ரத்து செய்யலாம் — முன்பணம் செலுத்தப்பட்ட பிறகும் கூட. எடுத்துக்காட்டாக, கையிருப்பு இல்லாதபோது, ஒப்புக்கொண்ட நேரத்திற்குள் நீங்கள் பொருட்களைப் பெறாதபோது, அல்லது வேறு காரணத்தால் ஆர்டரை நிறைவேற்ற முடியாதபோது. உங்களுக்கு மின்னஞ்சல் மூலம் அறிவிக்கப்படும். 25% முன்பணம் திரும்பத் தரப்படாது.',
    'உங்களால் ரத்து செய்தல் — முன்பணம் செலுத்தப்பட்ட பிறகு, பணத்தைத் திரும்பப் பெற ஆர்டரை நீங்கள் ரத்து செய்ய முடியாது. மாற்று வழிகளைப் பற்றி விவாதிக்க பண்ணையைத் தொடர்பு கொள்ளலாம், ஆனால் எந்த மாற்றமும் பண்ணையின் தனிப்பட்ட விருப்பத்தின் பேரில் மட்டுமே.',
    'பெறுதல் மற்றும் புத்துணர்வு — பண்ணை விளைபொருட்கள் விரைவில் கெட்டுப்போகக் கூடியவை. பெறும் நேரத்தில் நீங்கள் பொருட்களைச் சரிபார்க்க வேண்டும். பெற்ற பிறகு தரம் குறித்த புகார்கள் ஏற்றுக்கொள்ளப்பட மாட்டா.',
    'விலை — விலைகள் இலங்கை ரூபாயில் (LKR) காட்டப்படுகின்றன, மேலும் பணம் செலுத்தும்போது காட்டப்படும் கட்டணங்களை உள்ளடக்கியது. வெளிப்படையான விலைப் பிழைகள் ஆர்டர் உறுதி செய்யப்படுவதற்கு முன் திருத்தப்படலாம்.',
    'கட்டணங்கள் — கட்டணங்கள் PayHere மூலம் கையாளப்படுகின்றன. பண்ணை உங்கள் அட்டை விவரங்களைச் சேமிக்காது. கட்டண நுழைவாயில் கட்டணங்கள் திரும்பத் தரப்படாது.',
  ],
};

const TA_FARMER: TermsSection = {
  heading: 'விவசாயி நிபந்தனைகள்',
  clauses: [
    'பங்கு மற்றும் அனுமதி — விவசாயி கணக்கு பண்ணை மேலாளரின் மேற்பார்வையின் கீழ் பணி, பயிர், கால்நடை மற்றும் தயாரிப்புப் பகுதிகளுக்கான அணுகலை வழங்குகிறது. நிர்வாகி அனுமதிக்குப் பிறகுதான் அணுகல் வழங்கப்படும், மேலும் எந்த நேரத்திலும் மாற்றப்படலாம் அல்லது திரும்பப் பெறப்படலாம்.',
    'தயாரிப்புப் பட்டியல்கள் — நீங்கள் சந்தைக்குச் சமர்ப்பிக்கும் பொருட்கள் பண்ணை மேலாளர் அங்கீகரிக்கும் வரை வெளியிடப்படாது. மேலாளர் எந்தப் பட்டியலையும் நிராகரிக்கலாம் அல்லது அகற்றலாம்.',
    'பட்டியல்களின் துல்லியம் — நீங்கள் உள்ளிடும் பொருளின் பெயர், அளவு, அலகு, விலை, அறுவடைத் தேதி மற்றும் படங்களின் துல்லியத்திற்கு நீங்களே பொறுப்பு. பட்டியல்கள் உண்மையான, கிடைக்கக்கூடிய கையிருப்பை விவரிக்க வேண்டும்.',
    'பதிவுகளைப் பராமரித்தல் — நீங்கள் உள்ளிடும் பயிர் புதுப்பிப்புகள், கால்நடைப் பதிவுகள், தீவன அட்டவணைகள், உற்பத்திப் பதிவுகள் மற்றும் வருகை உண்மையாக இருக்க வேண்டும், சரியான நேரத்தில் உள்ளிடப்பட வேண்டும். இந்தப் பதிவுகள் ஊதியம், திட்டமிடல் மற்றும் வாடிக்கையாளர் தகவல்களுக்குப் பயன்படுத்தப்படுகின்றன.',
    'வருகை மற்றும் ஊதியம் — ஊதியமும் வருகையும் கணினியில் உள்ள பதிவுகளிலிருந்து கணக்கிடப்படுகின்றன. வருகை அல்லது உற்பத்தித் தரவைப் போலியாக உருவாக்குவது இடைநீக்கத்திற்கான காரணமாகும், மேலும் தவறான நடத்தையாகக் கருதப்படலாம்.',
    'தரம் மற்றும் உணவுப் பாதுகாப்பு — பூச்சிக்கொல்லிகள், தீவனம், சுகாதாரம் மற்றும் அறுவடைக் கையாளுதல் குறித்த பண்ணையின் அறிவுறுத்தல்களை நீங்கள் பின்பற்ற வேண்டும். தகுதியற்றவை என நீங்கள் அறிந்த பொருட்களைப் பட்டியலிட வேண்டாம்.',
    'நிறைவேற்றுதல் — ஒரு மேலாளர் உங்களுக்கு ஆர்டர் அல்லது பணியை ஒதுக்கியவுடன், அறிவுறுத்தப்பட்டபடி சரியான நேரத்தில் பொருட்களைத் தயாரிக்க வேண்டும். மீண்டும் மீண்டும் நிறைவேற்றத் தவறினால் அணுகல் இழக்கப்படலாம்.',
    'பதிவுகளின் உரிமை — பதிவுகள், படங்கள் மற்றும் பட்டியல்கள் உட்பட நீங்கள் கணினியில் உள்ளிடும் தரவு பண்ணைக்குச் சொந்தமானது, மேலும் அதன் செயல்பாடுகள், அறிக்கையிடல் மற்றும் வாடிக்கையாளர் தகவல்களுக்குப் பயன்படுத்தப்படலாம்.',
    'இரகசியத்தன்மை — வாடிக்கையாளர் விவரங்கள், விலை உத்தி அல்லது உள் பண்ணைத் தரவை பண்ணைக்கு வெளியே யாருக்கும் வெளியிட வேண்டாம்.',
  ],
};

// ==========================================

const doc = (
  title: string,
  intro: string,
  roleSection: TermsSection,
  sharedSection: TermsSection
): TermsDoc => ({
  title,
  updated: LAST_UPDATED,
  intro,
  // The role-specific clauses come first - they are the part the user actually
  // needs to read before agreeing.
  sections: [roleSection, sharedSection],
});

export const TERMS: Record<TermsLang, Record<TermsRole, TermsDoc>> = {
  en: {
    Customer: doc(
      'Customer Terms & Conditions',
      'Please read these terms before creating a customer account on the Annam Integrated Farm platform. By ticking the box on the registration form you confirm that you accept them.',
      EN_CUSTOMER,
      EN_SHARED
    ),
    Farmer: doc(
      'Farmer Terms & Conditions',
      'Please read these terms before creating a farmer account on the Annam Integrated Farm platform. By ticking the box on the registration form you confirm that you accept them.',
      EN_FARMER,
      EN_SHARED
    ),
  },
  si: {
    Customer: doc(
      'පාරිභෝගික නියම සහ කොන්දේසි',
      'Annam Integrated Farm පද්ධතියේ පාරිභෝගික ගිණුමක් සෑදීමට පෙර මෙම කොන්දේසි කියවන්න. ලියාපදිංචි පෝරමයේ කොටුව සලකුණු කිරීමෙන් ඔබ ඒවා පිළිගන්නා බව තහවුරු කරයි.',
      SI_CUSTOMER,
      SI_SHARED
    ),
    Farmer: doc(
      'ගොවි නියම සහ කොන්දේසි',
      'Annam Integrated Farm පද්ධතියේ ගොවි ගිණුමක් සෑදීමට පෙර මෙම කොන්දේසි කියවන්න. ලියාපදිංචි පෝරමයේ කොටුව සලකුණු කිරීමෙන් ඔබ ඒවා පිළිගන්නා බව තහවුරු කරයි.',
      SI_FARMER,
      SI_SHARED
    ),
  },
  ta: {
    Customer: doc(
      'வாடிக்கையாளர் விதிமுறைகள் மற்றும் நிபந்தனைகள்',
      'Annam Integrated Farm தளத்தில் வாடிக்கையாளர் கணக்கை உருவாக்கும் முன் இந்த நிபந்தனைகளைப் படிக்கவும். பதிவுப் படிவத்தில் பெட்டியைத் தேர்வு செய்வதன் மூலம் அவற்றை ஏற்றுக்கொள்வதை உறுதிப்படுத்துகிறீர்கள்.',
      TA_CUSTOMER,
      TA_SHARED
    ),
    Farmer: doc(
      'விவசாயி விதிமுறைகள் மற்றும் நிபந்தனைகள்',
      'Annam Integrated Farm தளத்தில் விவசாயி கணக்கை உருவாக்கும் முன் இந்த நிபந்தனைகளைப் படிக்கவும். பதிவுப் படிவத்தில் பெட்டியைத் தேர்வு செய்வதன் மூலம் அவற்றை ஏற்றுக்கொள்வதை உறுதிப்படுத்துகிறீர்கள்.',
      TA_FARMER,
      TA_SHARED
    ),
  },
};

// i18n hands us codes like "en-GB" or "si-LK", so match on the base code only and
// fall back to English for anything we do not have a translation for.
export function getTerms(language: string | undefined, role: string): TermsDoc {
  const base = (language || 'en').split('-')[0] as TermsLang;
  const lang: TermsLang = base in TERMS ? base : 'en';
  const termsRole: TermsRole = role === 'Farmer' ? 'Farmer' : 'Customer';
  return TERMS[lang][termsRole];
}
