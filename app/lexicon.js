/* SymptomMatch free-text understanding. Offline, deterministic, no network, no model.
   Maps everyday phrasings (English, MSA and Egyptian Arabic) to the model's own symptom codes.
   It only ever returns suggestions for the person to tap: it never scores a case, never touches
   the warning-sign gate and never changes the abstain rules. */
(function (global) {
  "use strict";

  /* One entry per symptom code in model.json. Each phrase is a way a real person might say it.
     These strings are data for the matcher only; the interface never shows them. */
  const LEXICON = {
    E_91: {
      en: ["fever", "feverish", "high temperature", "temperature", "running a temperature", "burning up", "feeling hot", "hot and cold"],
      ar: ["حرارة", "سخونية", "سخونة", "حمى", "جسمي سخن", "عندي حرارة", "حرارة عالية", "ارتفاع الحرارة", "سخونة عالية", "جسمي حار", "حرقان في الجسم", "سخونة وجسمي تعبان"],
    },
    E_53: {
      en: ["pain", "ache", "aching", "achy", "hurts", "hurting", "it hurts", "painful", "pain somewhere", "sore body", "back pain", "my back hurts", "pain in my back", "leg pain", "knee pain", "joint pain", "stomach ache", "belly ache", "head pain", "tooth pain", "headache", "head pain", "severe headache", "migraine", "abdominal pain", "tummy ache", "belly pain", "back ache", "muscle ache", "chest pain", "my chest hurts", "chest ache"],
      ar: ["وجع", "الم", "ألم", "الام", "آلام", "بيوجعني", "وجعني", "بتوجعني", "حاسس بوجع", "عندي وجع", "وجع شديد", "الم شديد", "وجع في الضهر", "وجع في الظهر", "ضهري بيوجعني", "ظهري بيوجعني", "وجع في الجسم", "وجع في رجلي", "وجع في الرجل", "وجع في المفاصل", "وجع في الركبة", "وجع في البطن", "بطني بتوجعني", "وجع في السنان", "وجع في الضرس", "وجع في ايدي", "وجع في الكتف", "وجع في الرقبة", "حاسس بوجع في جسمي", "صداع", "وجع في الصدر", "ألم في الصدر", "الم في الصدر", "وجع في صدري", "صداع شديد", "وجع في راسي", "ألم في البطن", "الم في البطن", "مغص", "وجع في الضرس", "وجع في السنان", "صداع نصفي", "وجع في راسي شديد", "ألم في الظهر", "الم في الظهر"],
    },
    E_159: {
      en: ["fainted", "passed out", "lost consciousness", "blacked out", "collapsed", "fainting", "keeled over"],
      ar: ["اغماء", "إغماء", "فقدت الوعي", "فقدان الوعي", "وقعت على الارض", "غبت عن الوعي", "اغماء وفقدان وعي", "جالي دوار ووقعت", "سقطت مغمى علي"],
    },
    E_129: {
      en: ["rash", "skin rash", "red skin", "redness on the skin", "spots on the skin", "hives", "lesions", "skin eruption", "bumps on the skin", "itching rash"],
      ar: ["طفح", "طفح جلدي", "حساسية في الجلد", "احمرار في الجلد", "بقع في الجلد", "حبوب في الجلد", "هرش في الجلد", "جلدي فيه بقع", "طفح وحكة", "بقع حمراء في جسمي", "حساسية جلدية"],
    },
    E_154: {
      en: ["pale", "very pale", "pale skin", "paleness", "looks white", "whitish skin", "lost colour"],
      ar: ["شحوب", "شاحب", "لوني اصفر", "وشي اصفر", "شحوب في الوجه", "بقي وجهي ابيض", "لوني بقي باهت", "شحوب شديد", "لساني وشفتي بقي فيهم شحوب"],
    },
    E_155: {
      en: ["heart racing", "palpitations", "heart pounding", "fast heartbeat", "my heart is beating fast", "fluttering heart", "racing heart"],
      ar: ["خفقان", "تسارع ضربات القلب", "قلبي بيدق بسرعة", "ضربات قلبي سريعة", "حاسس بقلبي في زوري", "رفرفة في القلب", "نبض قلبي عالي", "قلبي بيرف"],
    },
    E_210: {
      en: ["vomited blood", "throwing up blood", "blood in vomit", "coffee ground vomit", "vomiting blood", "dark vomit"],
      ar: ["تقيؤ دم", "ترجيع دم", "قيء دم", "دم في الترجيع", "رجعت دم", "ترجيع بلون بني غامق", "استفرغت دم", "قيء بلون القهوة"],
    },
    E_140: {
      en: ["black stools", "black stool", "dark stool", "tarry stool", "coal like stools", "black poop", "stool is black"],
      ar: ["براز اسود", "براز غامق", "خرية سودا", "خروج براز اسود", "لون البراز اسود", "براز زي الفحم", "تغوطت اسود"],
    },
    E_51: {
      en: ["diarrhea", "diarrhoea", "loose stools", "loose stool", "watery stool", "going to the toilet a lot", "frequent stools", "runny tummy", "the runs"],
      ar: ["اسهال", "إسهال", "اسهال شديد", "براز سايل", "خرج سايل", "دخلت الحمام كتير", "تغوط كتير", "كرشي بقت سايبة", "اسهال ومغص", "تغوط مائي"],
    },
    E_75: {
      en: ["choking", "suffocating", "feel like I am choking", "something stuck in my throat", "cannot get air", "air hunger", "lump in my throat"],
      ar: ["خنقة", "حاسس بخنقة", "خنقة في زوري", "حاسس اني مختنق", "حاجة واقفة في زوري", "حاسس ان الهوا مش واصل", "ضيق وخنقة", "زوري بيتقفل"],
    },
    E_89: {
      en: ["constant fatigue", "always tired", "tired all the time", "chronic fatigue", "exhausted", "no energy", "worn out", "fatigue"],
      ar: ["تعب مستمر", "تعبان طول الوقت", "دايما تعبان", "ارهاق", "إرهاق", "مفيش طاقة", "جسمي مهدود", "تعب مزمن", "تعبان من غير مجهود", "انهك جسمي"],
    },
    E_114: {
      en: ["irritable", "mood swings", "unstable mood", "short tempered", "bad mood", "mood changes", "agitated", "easily annoyed"],
      ar: ["مزاجي متقلب", "عصبي", "متوتر", "مزاجي وحش", "بتعصب بسرعة", "عصبية زيادة", "حالتي النفسية متقلبة", "مش متحمل حاجة", "متضايق طول الوقت"],
    },
    E_82: {
      en: ["dizzy", "dizziness", "about to faint", "light headed", "feeling faint", "head spinning", "vertigo"],
      ar: ["دوار", "دوخة", "دوخة شديدة", "الدنيا بتلف", "حاسس اني هغمى", "راسي بتلف", "دوار ودوخة", "مش قادر اقف من الدوخة", "دوخة وقرب اغماء"],
    },
    E_148: {
      en: ["nausea", "nauseous", "feel like vomiting", "want to vomit", "sick to my stomach", "queasy", "urge to vomit"],
      ar: ["غثيان", "حاسس بغثيان", "نفسي ارجع", "حاسس اني هرجع", "رغبة في الترجيع", "كرشي بتلف", "حاسس بلوعة", "غثيان وقيء", "معدتي تعبانة ونفسي استفرغ"],
    },
    E_94: {
      en: ["chills", "shivering", "shivers", "feeling cold and shaking", "teeth chattering", "rigors", "cold shivers"],
      ar: ["رجفة", "قشعريرة", "قشعريرة وبرد", "رجفة وبرد", "جسمي بيرتجف", "سقعان وبترعش", "حرارة ورجفة", "قشعريرة وارتعاش", "بتكسف من البرد"],
    },
    E_220: {
      en: ["chest pain on deep breath", "pain when I breathe in", "chest hurts when breathing", "sharp chest pain breathing", "chest pain when I cough", "pleuritic pain", "chest hurts when I breathe", "hurts when I breathe", "pain when breathing", "hurts to breathe"],
      ar: ["الم في الصدر عند الشهيق", "ألم في الصدر عند التنفس", "صدري بيوجعني لما اخد نفس", "وجع في الصدر مع الشهيق", "الم في الصدر عند الكحة", "الصدر بيوجعني لما اتنفس"],
    },
    E_161: {
      en: ["loss of appetite", "no appetite", "not hungry", "full quickly", "cannot finish meals", "eating less", "lost my appetite", "feel full after a few bites"],
      ar: ["فقدان الشهية", "مفيش شهية", "مش قادر اكل", "مش جعان", "باكل قليل", "بشبع بسرعة", "بشبع من اول لقمة", "شهيتي قلت", "نفسي مسدودة عن الاكل"],
    },
    E_179: {
      en: ["blood in stool", "blood in my poop", "clots in stool", "rectal bleeding", "bloody stool", "blood when I go to the toilet"],
      ar: ["دم في البراز", "دم مع الخروج", "نزيف مع البراز", "براز فيه دم", "دم في الحمام", "جلطات دم في البراز", "دم احمر في البراز"],
    },
    E_162: {
      en: ["weight loss in 3 months", "lost weight recently", "losing weight without trying", "weight going down", "dropped weight"],
      ar: ["نقص في الوزن", "وزني قل", "وزني بينزل", "خسيت من غير دايت", "نزلة وزن في التلات شهور", "وزني نقص بسرعة"],
    },
    E_173: {
      en: ["heartburn", "acid taste", "acid reflux", "burning in my chest after eating", "sour taste in mouth", "acid in my throat", "burning stomach"],
      ar: ["حرقة في المعدة", "حرقان في المعدة", "حموضة", "طعم حمضي في الفم", "ارتجاع", "حرقة في الصدر بعد الاكل", "حمض صاعد في زوري", "حرقان في المعدة والفم"],
    },
    E_33: {
      en: ["pain better leaning forward", "chest pain better sitting up leaning", "pain eases when I lean forward", "relieved by sitting forward"],
      ar: ["الالم بيخف لما اميل لقدام", "وجع بيخف لما اتكئ لقدام", "الم الصدر بيخف بالانحناء لقدام", "الالم يخف بالجلوس والانحناء"],
    },
    E_218: {
      en: ["worse with exertion", "better at rest", "hurts when I move around", "worse when I walk", "eases when I rest", "pain on effort"],
      ar: ["بيزيد مع المجهود", "بيزيد لما اتحرك", "بيزيد مع المشي", "بيخف بالراحة", "بيخف لما اقعد", "تعب مع المجهود وبيخف بالراحة"],
    },
    E_93: {
      en: ["numb feet", "tingling in my feet", "pins and needles in feet", "feet feel asleep", "burning in my feet", "numb toes"],
      ar: ["تنميل في القدمين", "تنميل في رجلي", "رجليني بتنمل", "وخز في القدمين", "حاسس ان رجلي منملة", "تنميل في صوابع رجلي", "حرقان في القدمين"],
    },
    E_66: {
      en: ["shortness of breath", "short of breath", "breathless", "cannot breathe properly", "hard to breathe", "out of breath", "trouble breathing", "cant breathe", "dyspnea", "cant get my breath", "breathing trouble"],
      ar: ["ضيق نفس", "ضيق في التنفس", "نهجان", "مش قادر اتنفس", "نفسي بيتقل", "تعبان في النفس", "مخنوق ومش عارف اتنفس", "بلهث بسرعة", "نفسي قصير", "كتمة", "كتمة في النفس", "نفسي واقف", "مخنوق"],
    },
    E_163: {
      en: ["vaginal discharge", "discharge from the vagina", "unusual discharge", "white discharge", "smelly discharge"],
      ar: ["افرازات مهبلية", "إفرازات مهبلية", "افرازات غريبة", "افرازات لها ريحة", "نزول افرازات"],
    },
    E_30: {
      en: ["bloated", "bloating", "swollen abdomen", "belly feels swollen", "distended stomach", "gassy and bloated", "tight belly"],
      ar: ["انتفاخ في البطن", "انتفاخ", "كرشي منتفخة", "بطني منتفخ", "غازات وانتفاخ", "بطني كبرت", "انتفاخ وغازات", "كرشي مقلوبة"],
    },
    E_127: {
      en: ["watery eyes", "excessive tears", "eyes watering", "tearing eyes", "eyes keep running"],
      ar: ["دموع زائدة", "عيني بتدمع", "دموع من عيني", "عينيني بتدموع", "دموع كتير من غير سبب"],
    },
    E_181: {
      en: ["runny nose", "blocked nose", "stuffy nose", "congestion", "nose is blocked", "nose running", "nasal congestion", "cant breathe through my nose", "cold symptoms", "head cold"],
      ar: ["زكام", "رشح", "انسداد الانف", "سيلان الانف", "مناخيري مسدودة", "مناخيري بتسيل", "انسداد في الانف", "زورخ", "احتقان في الانف", "مش قادر اتنفس من مناخيري", "نزلة برد", "نزله برد", "زورخ", "برد"],
    },
    E_88: {
      en: ["too tired for daily activities", "cannot do my usual activities", "tired after small effort", "no energy for the day", "cannot get out of bed tired", "exhausted doing normal things"],
      ar: ["تعب يمنعني من الانشطة", "مش قادر اعمل شغلي", "بتعب من اي مجهود", "مش قادر اقوم من السرير", "التعب موقف حياتي", "بتعب من اقل حاجة", "مش قادر اكمل يومي"],
    },
    E_43: {
      en: ["seizure", "convulsion", "fits", "epileptic fit", "absence episode", "shaking episode", "lost awareness for a moment"],
      ar: ["تشنج", "تشنج", "نوبة تشنج", "صرع", "نوبة صرع", "غبت لحظة", "تشنجات", "جالي تشنج", "نوبة وفقدان وعي مؤقت"],
    },
    E_156: {
      en: ["face weakness on one side", "one side of my face droops", "face drooping", "mouth drooping to one side", "one side of face is numb"],
      ar: ["ضعف في جانب الوجه", "وشي مايل على جنب", "نص وشي واقع", "شلل نصفي في الوجه", "فمي مايل", "جانب من وشي مش حاسس بيه"],
    },
    E_144: {
      en: ["muscle pain all over", "body aches", "widespread muscle pain", "aching all over", "muscles hurt", "aching body", "body pain everywhere", "body ache", "aching muscles"],
      ar: ["الم في العضلات", "آلام عضلية", "جسمي كله بيوجعني", "وجع في كل جسمي", "تكسر في الجسم", "حاسس ان جسمي مكسر", "آلام في العضلات", "وجع في العضلات", "جسمي مكسر", "مكسر", "تكسر", "جسمي متكسر", "وجع في العضلات"],
    },
    E_216: {
      en: ["pain worse with movement", "hurts when I move", "joint pain on movement", "pain when walking", "movement makes it worse"],
      ar: ["الالم بيزيد بالحركة", "بيوجعني لما اتحرك", "وجع في المفاصل مع الحركة", "الالم بيزيد لما امشي", "حركة بتحسسني بوجع"],
    },
    E_201: {
      en: ["cough", "coughing", "dry cough", "chesty cough", "I have a cough", "keep coughing", "coughing a lot"],
      ar: ["كحة", "سعال", "بكح", "عندي كحة", "كحة ناشفة", "كحة ببلغم", "بكح كتير", "كحة مستمرة", "بكح من امبارح"],
    },
    E_217: {
      en: ["worse lying down", "better sitting up", "worse when I lie flat", "cannot lie flat", "breathless lying down", "eases when I sit up"],
      ar: ["بيزيد بالاستلقاء", "بيخف بالجلوس", "مش قادر انام على ضهري", "بتعب لما انام", "بيزيد لما ارقد", "بيخف لما اقعد", "ضيق نفس وقت النوم على الظهر"],
    },
    E_215: {
      en: ["worse after eating", "pain after meals", "hurts after food", "symptoms after eating", "worse when I eat"],
      ar: ["بيزيد بعد الاكل", "وجع بعد الاكل", "الالم بعد الوجبات", "بتعب بعد ما اكل", "اعراض بعد الاكل", "بطني بتوجعني بعد الاكل"],
    },
    E_64: {
      en: ["breathless with small effort", "short of breath walking upstairs", "breathless on stairs", "tired and breathless with light activity", "cannot climb stairs"],
      ar: ["ضيق نفس مع مجهود بسيط", "بتنهج من اقل مجهود", "بتعب وبتنهج لما اطلع السلم", "نهجان مع المشي القليل", "مش قادر اطلع سلم"],
    },
    E_96: {
      en: ["weight gain", "gaining weight", "put on weight recently", "heavier lately"],
      ar: ["زيادة في الوزن", "وزني زاد", "تخنت", "وزني بيزيد", "زيادة وزن حديثة"],
    },
    E_50: {
      en: ["sweating a lot", "excessive sweating", "sweaty", "night sweats", "drenched in sweat", "clammy"],
      ar: ["تعرق زائد", "عرق كتير", "بتعرق بزيادة", "عرق ليلي", "جسمي بيعرق", "تعرق غزير", "عرقان جدا"],
    },
    E_97: {
      en: ["sore throat", "throat pain", "my throat hurts", "painful swallowing throat", "scratchy throat", "throat infection", "burning throat"],
      ar: ["التهاب في الحلق", "التهاب الحلق", "زوري بيوجعني", "وجع في الزور", "حلقي بيوجعني", "زوري ملتهب", "الم في الحلق", "زوري حرش", "حلقي بيعور"],
    },
    E_9: {
      en: ["swollen lymph nodes", "swollen glands", "tender glands in my neck", "lumps in my neck", "painful glands"],
      ar: ["غدد لمفاوية متضخمة", "تضخم الغدد", "غدد في رقبتي", "حاجة في رقبتي بتوجعني", "غدد متورمة", "تورم في الغدد"],
    },
    E_76: {
      en: ["slightly dizzy", "a bit dizzy", "mild dizziness", "light dizziness", "head feels light"],
      ar: ["دوار خفيف", "دوخة خفيفة", "دوخت شوية", "حاسس بدوخة بسيطة", "راسي لفة شوية"],
    },
    E_65: {
      en: ["trouble swallowing", "difficult to swallow", "cannot swallow", "pain when swallowing", "food gets stuck"],
      ar: ["صعوبة في البلع", "مش قادر ابلع", "البلع صعب", "بحس بالاكل واقف في زوري", "بلع مؤلم", "صعوبة بلع"],
    },
    E_74: {
      en: ["red eyes", "eye redness", "my eye is red", "bloodshot eyes", "red itchy eyes"],
      ar: ["احمرار في العين", "عيني حمرا", "عيني محمرة", "احمرار العين", "عينيني حمرا"],
    },
    E_205: {
      en: ["cannot open my mouth fully", "jaw pain", "my jaw hurts", "lockjaw", "trismus", "jaw stiffness"],
      ar: ["مش قادر افتح فمي", "صعوبة في فتح الفم", "فكي بيوجعني", "وجع في الفك", "فكي مقفول", "تشنج في الفك"],
    },
    E_63: {
      en: ["slurred speech", "trouble speaking", "my words come out wrong", "cannot find words", "speech is unclear", "hard to talk"],
      ar: ["ثقل في الكلام", "كلامي متلخبط", "مش قادر اتكلم", "لساني تقل", "كلامي مش واضح", "صعوبة في الكلام", "بتلعتم في كلامي"],
    },
    E_128: {
      en: ["brief episodes cannot breathe", "sudden breathless spells", "episodes of not breathing", "attacks of breathlessness", "breathless spells"],
      ar: ["نوبات قصيرة من ضيق النفس", "بيجيلي نوبات مش قادر اتنفس", "نوبات ضيق نفس متكررة", "حصص ضيق نفس قصيرة"],
    },
    E_190: {
      en: ["more saliva", "excess saliva", "drooling", "mouth watering a lot", "spitting a lot"],
      ar: ["زيادة اللعاب", "لعاب كتير", "ريقي بيزيد", "بلع الريق صعب واللعاب كتير", "لعابي بيخرج من غير ما احس"],
    },
    E_39: {
      en: ["confused", "disoriented", "cannot concentrate", "confusion", "not making sense", "feeling spaced out confused"],
      ar: ["تشوش", "مشوش", "تايه", "مش قادر اركز", "تشوش في الذهن", "مش فاهم حاجة", "تايه ومش مركز"],
    },
    E_212: {
      en: ["hoarse voice", "voice is hoarse", "lost my voice", "deeper voice", "raspy voice", "voice changed"],
      ar: ["بحة", "بحة في الصوت", "صوتي اتغير", "صوتي تعبان", "صوتي بقى غليظ", "صوتي راح", "بح صوتي"],
    },
    E_206: {
      en: ["mouth ulcers", "mouth sores", "canker sores", "sores inside my mouth", "blisters in my mouth"],
      ar: ["تقرحات في الفم", "قرح في الفم", "حبوب في الفم", "لساني فيه قرح", "قرحة في بوقي", "تقرحات في اللسان"],
    },
    E_52: {
      en: ["double vision", "seeing double", "two of everything", "blurred and doubled vision"],
      ar: ["رؤية مزدوجة", "بشوف حاجتين", "بشوف دوبل", "الصورة بتبقى مزدوجة", "نظري بقى مزدوج"],
    },
    E_203: {
      en: ["coughing fits", "coughing spells", "intense coughing", "cannot stop coughing", "cough attack", "coughing until I gag"],
      ar: ["نوبات كحة شديدة", "كحة متقطعة بشدة", "بكح لحد ما اتخنق", "نوبات كح متكررة", "كحة بتجيلي في نوبات"],
    },
    E_38: {
      en: ["jaw weakness", "jaw feels weak", "jaw pain when chewing", "chewing tires my jaw"],
      ar: ["ضعف في الفك", "فكي تعبان", "فكي بيتعب لما اكل", "ضعف في عضلة الفك"],
    },
    E_172: {
      en: ["hard to open my eyelids", "cannot raise my eyelids", "drooping eyelids", "eyelids heavy", "ptosis"],
      ar: ["صعوبة في فتح الجفن", "جفني واقع", "عيني مش قادر افتحها", "جفوني تقيلة", "جفني بيرخي"],
    },
    E_84: {
      en: ["weak arms and legs", "weakness in both arms", "weak legs", "cannot lift my arms", "legs feel weak", "weakness in both legs"],
      ar: ["ضعف في الذراعين والساقين", "ضعف في رجلي", "ضعف في ايديا", "رجلي مش شايلة جسمي", "ضعف في الاطراف", "ايديا ورجلي فيهم ضعف"],
    },
    E_90: {
      en: ["weakness worse with fatigue", "weakness when tired", "weakness worse with stress", "strength goes with tiredness"],
      ar: ["ضعف يزيد مع التعب", "بتضعف لما اتعب", "ضعف مع التوتر", "قوتي بتقل لما اتعب"],
    },
    E_211: {
      en: ["vomited several times", "vomiting repeatedly", "threw up many times", "kept vomiting", "repeated vomiting", "vomiting", "threw up", "vomited", "throwing up"],
      ar: ["تقيؤ متكرر", "رجعت كتير", "بترجع كذا مرة", "استفراغ متكرر", "ترجيع كتير", "رجعت اكتر من مرة", "ترجيع", "استفراغ", "استفرغت", "قيء", "برجع", "رجعت", "بستفرغ"],
    },
    E_166: {
      en: ["vomit after coughing", "threw up after a coughing fit", "coughing then vomiting", "vomiting after cough"],
      ar: ["تقيؤ بعد الكحة", "رجعت بعد الكحة", "بكح وبعدين ارجع", "ترجيع بعد نوبات الكح"],
    },
    E_112: {
      en: ["noisy breathing", "wheeze breathing in", "stridor", "breathing sounds noisy", "whistling when breathing in", "noisy breath"],
      ar: ["صوت في التنفس", "نفسي فيه صوت", "صفير عند الشهيق", "تنفسي مسموع", "صوت صفارة في نفسي", "نفسي بيصفر"],
    },
    E_178: {
      en: ["unusual bruising", "bruises easily", "bleeding easily", "bruises for no reason", "small red spots on skin bleeding", "easy bruising"],
      ar: ["كدمات غير معتادة", "بجيللي كدمات من غير سبب", "نزيف غير معتاد", "كدمات زرقا", "بضعف ونزيف بسهولة", "بقع زرقا في جسمي"],
    },
    E_151: {
      en: ["swelling", "swollen", "swelling in my body", "swollen leg", "swollen ankle", "swollen face", "puffy"],
      ar: ["تورم", "ورم في الجسم", "تورم في الرجل", "تورم في الكاحل", "تورم في الوجه", "جسمي وارم", "انتفاخ في رجلي"],
    },
    E_45: {
      en: ["coughing up blood", "blood in my sputum", "blood when I cough", "bloody phlegm", "haemoptysis"],
      ar: ["كحة مع دم", "دم مع الكحة", "بكح دم", "بلغم فيه دم", "دم في البلغم", "طلع دم مع الكحة"],
    },
    E_194: {
      en: ["high pitched sound breathing in", "squeaky breathing", "stridor sound", "sharp noise when breathing"],
      ar: ["صفير حاد عند الشهيق", "صوت حاد في النفس", "صفارة قوية عند التنفس", "صوت حاد في زوري وقت النفس"],
    },
    E_83: {
      en: ["weak facial muscles", "face feels weak", "facial weakness", "cannot close my eye", "weak eyelids and face"],
      ar: ["ضعف في عضلات الوجه", "وشي ضعيف", "مش قادر اقفل عيني", "ضعف في وشي وجفوني", "وشي مرتخي"],
    },
    E_157: {
      en: ["numbness in arms and legs", "numb around my mouth", "tingling in hands and feet", "numbness in hands", "pins and needles in arms"],
      ar: ["تنميل في الذراعين والساقين", "تنميل حول الفم", "تنميل في ايديا ورجلي", "وخز في الاطراف", "تنميل في وشي وايديا"],
    },
    E_176: {
      en: ["weakness in one limb", "one arm is weak", "one leg is weak", "weakness on one side", "my arm feels weak"],
      ar: ["ضعف في طرف واحد", "ضعف في ذراعي", "ضعف في رجلي الشمال", "ضعف في جانب واحد", "ايدي مش قادرة تشيل حاجة"],
    },
    E_42: {
      en: ["contact with something I am allergic to", "allergy", "allergic reaction", "ate something I am allergic to", "touched something I react to", "allergen exposure"],
      ar: ["تعرضت لمادة عندي حساسية منها", "حساسية", "اكلت حاجة عندي حساسية منها", "لمست حاجة بتعمللي حساسية", "جالي حساسية من حاجة", "تعرضت لمادة عندي حساسية منها"],
    },
    E_214: {
      en: ["wheezing", "wheeze when breathing out", "whistling chest", "chest wheeze", "wheezy"],
      ar: ["صفير عند الزفير", "تزييق في الصدر", "صدرى بيصفر", "صفير في نفسي", "تزييق في نفسي", "نفسي فيه تزييق"],
    },
    E_150: {
      en: ["cannot pass stools", "cannot pass gas", "constipation severe", "no bowel movement", "cannot poop at all", "blocked bowels", "constipation", "cannot poop", "no bowel movement"],
      ar: ["مش قادر اخرج غازات", "مش قادر اتغوط", "امساك شديد", "مفيش خروج براز", "بطني مقفولة تماما", "مش قادر اخرج لا غاز ولا براز", "امساك", "إمساك", "امساك شديد", "مفيش حمام"],
    },
    E_32: {
      en: ["decreased appetite", "eating much less", "not interested in food", "appetite is down", "little appetite"],
      ar: ["قلة الشهية", "شهيتي قلت", "مش جعان خالص", "باكل اقل", "مفيش نفس للاكل"],
    },
    E_221: {
      en: ["pain worse when coughing", "hurts when I cough", "pain on straining", "chest pain when coughing", "pain worse when I sneeze"],
      ar: ["الالم بيزيد مع الكحة", "بيوجعني لما اكح", "الم مع الحزق", "وجع لما اعطس", "بيزيد مع الكحة او الحزق"],
    },
    E_202: {
      en: ["whooping cough", "whoop", "pertussis", "cough with a whoop", "gasping after coughing"],
      ar: ["كحة ديكية", "شاهوق", "كحة بصوت شهقة", "كحة شاهوق", "كحة بتخلص بشهقة"],
    },
    E_219: {
      en: ["worse at night", "symptoms worse at night", "night time is worse", "gets worse in the evening", "only at night"],
      ar: ["اعراض تزيد بالليل", "بيزيد بالليل", "بالليل بيبقى اسوأ", "بس بالليل", "اعراضي بتبقى اسوأ بالليل"],
    },
    E_170: {
      en: ["severe eye itching", "eyes itch a lot", "itchy eyes", "cannot stop rubbing my eyes", "eye itching"],
      ar: ["حكة شديدة في العين", "عيني بتحكني", "حكة في عيني", "عينيني بتحك", "بهرش في عيني كتير"],
    },
    E_77: {
      en: ["cough with coloured sputum", "green phlegm", "yellow phlegm", "coughing up phlegm", "sputum", "rusty sputum"],
      ar: ["كحة ببلغم ملون", "بلغم اصفر", "بلغم اخضر", "كحة ببلغم", "بطلع بلغم", "بلغم ملون"],
    },
    E_13: {
      en: ["getting worse over 2 weeks", "worse over two weeks", "less effort triggers symptoms now", "slowly worsening breathing", "worsening over weeks"],
      ar: ["بيزيد خلال اسبوعين", "بيسوء على مدى اسبوعين", "بقيت بتعب من مجهود اقل", "تعبان بيزيد كل اسبوع", "الحالة بتسوء تدريجيا"],
    },
    E_14: {
      en: ["chest pain at rest", "chest pain when sitting still", "chest pain without effort", "chest pain doing nothing"],
      ar: ["الم في الصدر وقت الراحة", "وجع في الصدر وانا قاعد", "الم في الصدر من غير مجهود", "صدري بيوجعني وانا مرتاح"],
    },
    E_169: {
      en: ["itchy nose", "itchy throat", "nose itching", "sneezing itchy nose", "itching in nose and throat"],
      ar: ["حكة في الانف", "حكة في الحلق", "مناخيري بتحكني", "حكة في الانف والزور", "بهرش في مناخيري"],
    },
    E_177: {
      en: ["numbness anywhere", "tingling", "pins and needles", "numbness in my body", "numb spot", "loss of feeling somewhere"],
      ar: ["تنميل", "تنميل في اي مكان", "وخز", "حاسس بتنميل", "مكان في جسمي منمل", "حاسس بوخز في جسمي"],
    },
    E_175: {
      en: ["generally unwell", "feeling unwell", "new fatigue", "feeling run down", "not feeling myself", "under the weather", "feeling sick lately", "unwell", "feeling ill", "feeling sick", "run down"],
      ar: ["تعب جديد", "حاسس بتوعك", "حاسس اني تعبان", "جسمي تعبان من كام يوم", "حاسس اني مش طبيعي", "توعك عام", "حاسس اني هتعب", "تعبان", "تعبانة", "تعب", "تعبانة خالص", "حاسس بتعب", "جسمي تعبان", "حاسس اني مش تمام"],
    },
    E_174: {
      en: ["unintentional weight loss", "losing weight without trying", "weight dropped", "clothes are loose", "lost weight"],
      ar: ["نقص غير مقصود في الوزن", "وزني بينزل من غير سبب", "هدومي بقت واسعة", "خسيت من غير مجهود", "وزني نقص من غير دايت"],
    },
    E_145: {
      en: ["heavy periods", "long periods", "very heavy period", "period lasts too long", "heavy menstrual bleeding"],
      ar: ["دورة غزيرة", "دورة شهرية غزيرة", "الدورة طويلة", "نزيف الدورة كتير", "الدورة بقت غزيرة وطويلة"],
    },
    E_92: {
      en: ["cheeks suddenly red", "flushed cheeks", "red cheeks", "face flushes red", "cheeks burning red"],
      ar: ["احمرار مفاجئ في الوجنتين", "وداني بتحمر", "وجنتي بتحمر فجأة", "وشي بيحمر", "احمرار في الخدين"],
    },
    E_192: {
      en: ["stiff neck", "neck stiffness", "cannot turn my head", "neck is hard to move", "painful stiff neck"],
      ar: ["تيبس في الرقبة", "رقبتي متيبسة", "مش قادر الف رقبتي", "رقبتي بتوجعني وصعب احركها", "تيبس وصعوبة في لف الرقبة"],
    },
    E_193: {
      en: ["muscle spasms", "spasms in my face", "twitching muscles", "cramps and spasms", "muscle twitching"],
      ar: ["تشنجات عضلية", "تشنجات في الوجه", "عضلاتي بتشد", "تقلصات في العضلات", "شد في الرقبة والجسم", "تشنجات في الرقبة والجسم"],
    },
    E_168: {
      en: ["cannot keep my tongue in my mouth", "tongue keeps slipping out", "tongue out of mouth", "cannot control my tongue"],
      ar: ["لساني بيخرج من فمي", "مش قادر اخلي لساني جوه", "لساني مش تحت السيطرة", "لساني بيرف من بوقي"],
    },
    E_180: {
      en: ["cannot control eye direction", "eyes move on their own", "eyes drift", "cannot move my eyes where I want"],
      ar: ["مش قادر اتحكم في اتجاه نظري", "عيني بتتحرك لوحدها", "عينيني بتروح لجنب", "نظري مش في اتجاهه"],
    },
    E_67: {
      en: ["waking up breathless", "woken up choking", "breathless at night waking", "wake up cannot breathe", "night choking"],
      ar: ["بصحى مختنق", "بتصحى من النوم مش قادر اتنفس", "اختناق بالليل", "بصحى من النوم بضيق نفس", "بيجيلي خنقة وانا نايم"],
    },
    E_171: {
      en: ["detached from reality", "feeling detached", "unreal feeling", "dissociation", "feel like I am outside my body", "surroundings feel unreal"],
      ar: ["حاسس بالانفصال عن الواقع", "حاسس اني مش موجود", "الدنيا حواليا مش حقيقية", "حاسس اني برا جسمي", "حالة انفصال عن الواقع"],
    },
    E_111: {
      en: ["fear I was about to die", "felt like I was dying", "panic that I will die", "sudden fear of death", "felt death was coming"],
      ar: ["خوف من الموت", "حسيت اني هموت", "فزع وخوف من الموت", "جالي احساس اني بمصيري", "خوف مفاجئ اني هموت"],
    },
    E_182: {
      en: ["green nasal discharge", "yellow nasal discharge", "green mucus from nose", "thick coloured snot", "yellow snot"],
      ar: ["افرازات انفية خضراء", "افرازات صفراء من الانف", "بلغم اصفر في مناخيري", "مخاط اصفر", "نزول صديد من الانف"],
    },
    E_103: {
      en: ["lost my sense of smell", "cannot smell", "no smell", "smell has gone", "anosmia"],
      ar: ["فقدت حاسة الشم", "مش شامم حاجة", "حاسة الشم راحت", "مش قادر اشم", "شمي ضاع"],
    },
    E_23: {
      en: ["stop breathing during sleep", "breathing stops at night", "sleep apnoea", "snoring with gasping", "gasping in sleep"],
      ar: ["توقف التنفس اثناء النوم", "نفسي بيقف وانا نايم", "الشخير مع وقفة نفس", "بوقف تنفس وانا نايم", "نفسي بيتقطع في النوم"],
    },
    E_188: {
      en: ["pale stools and dark urine", "light stools dark urine", "clay coloured stools", "urine is dark and stool pale"],
      ar: ["براز فاتح وبول غامق", "براز لونه فاتح", "لون البراز فاتح والبول غامق", "البول غامق والبراز فاتح"],
    },
    E_164: {
      en: ["irregular heartbeat", "heart skips a beat", "uneven pulse", "heart rhythm is irregular", "heart flutters irregularly"],
      ar: ["عدم انتظام ضربات القلب", "قلبي بيدق بشكل غير منتظم", "نبض قلبي متقطع", "قلبي بيتهز", "ضربات قلبي مش منتظمة"],
    }
  };

  /* ---------- normalisation ---------- */
  const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
  const AR_DIGITS = /[\u0660-\u0669]/g;
  const WORD_SPLIT = /[^\p{L}\p{N}\p{M}]+/u;

  function normalize(s) {
    return String(s == null ? "" : s)
      .toLowerCase()
      .replace(AR_DIGITS, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(DIACRITICS, "")
      .replace(/[\u0623\u0625\u0622\u0671]/g, "\u0627")
      .replace(/\u0624/g, "\u0648")
      .replace(/\u0626/g, "\u064A")
      .replace(/\u0649/g, "\u064A")
      .replace(/\u0629/g, "\u0647");
  }

  /* One token, reduced to the form both sides of a match share: no case, no hamza
     variants, no leading conjunction/article, no possessive ending. */
  function canon(token) {
    let t = normalize(token);
    if (t.length > 5 && /^(بال|كال|فال)/.test(t)) t = t.slice(3);
    else if (t.length > 4 && /^(لل|ال)/.test(t)) t = t.slice(2);
    if (t.length > 3 && t.charAt(0) === "\u0648") {
      t = t.slice(1);
      if (t.length > 4 && /^(لل|ال)/.test(t)) t = t.slice(2);
    }
    if (t.length >= 5 && /(ها|هم|كم)$/.test(t)) t = t.slice(0, -2);
    if (t.length >= 4 && /[\u064A\u0647\u0643]$/.test(t)) t = t.slice(0, -1);
    return t;
  }

  function tokensOf(text) {
    return String(text == null ? "" : text).split(WORD_SPLIT).filter(Boolean);
  }

  /* ---------- index (built once, offline) ---------- */
  const MAX_PHRASE = 5;
  const INDEX = Object.create(null);      // canonical phrase -> [code]
  const VOCAB = Object.create(null);      // code -> [canonical tokens] (for nearest suggestions)

  function phraseKey(phrase) {
    return tokensOf(phrase).map(canon).join(" ");
  }

  Object.keys(LEXICON).forEach(function (code) {
    const entry = LEXICON[code];
    const vocab = new Set();
    ["en", "ar"].forEach(function (lang) {
      (entry[lang] || []).forEach(function (phrase) {
        const key = phraseKey(phrase);
        if (!key) return;
        const bucket = INDEX[key] || (INDEX[key] = []);
        if (bucket.indexOf(code) < 0) bucket.push(code);
        key.split(" ").forEach(function (tok) { if (tok.length >= 2) vocab.add(tok); });
      });
    });
    VOCAB[code] = Array.from(vocab);
  });

  /* ---------- negation ---------- */
  const NEG1 = new Set(["مش", "ما", "لا", "مفيش", "بدون", "بلا", "ليس", "غير", "دون", "معدش", "no", "not", "without", "never", "dont", "doesnt", "didnt", "isnt", "non"]);
  const NEG2 = new Set(["من غير", "ما فيش", "من دون", "no longer", "no sign"]);

  function negatedBefore(c, start) {
    for (let back = 1; back <= 3; back++) {
      const j = start - back;
      if (j < 0) break;
      if (NEG1.has(c[j])) return true;
      if (back >= 2 && NEG2.has(c.slice(j, start).join(" "))) return true;
    }
    return false;
  }

  /* ---------- matching ---------- */
  /* Returns [{codes, text}] in reading order. `text` is the person's own words.
     The longest phrase wins, then the earliest: "my chest hurts when I breathe"
     is the breathing-related chest pain, not the generic "my chest hurts". */
  function understand(text) {
    const words = tokensOf(text);
    const c = words.map(canon);
    const found = [];
    const negated = [];
    const candidates = [];
    for (let i = 0; i < words.length; i++) {
      const max = Math.min(MAX_PHRASE, words.length - i);
      for (let len = max; len >= 1; len--) {
        const bucket = INDEX[c.slice(i, i + len).join(" ")];
        if (bucket) { candidates.push({ start: i, len: len, codes: bucket.slice() }); break; }
      }
    }
    candidates.sort(function (a, b) { return b.len - a.len || a.start - b.start; });
    const taken = [];
    candidates.forEach(function (cand) {
      const overlaps = taken.some(function (t) { return cand.start < t.start + t.len && t.start < cand.start + cand.len; });
      if (!overlaps) taken.push(cand);
    });
    taken.sort(function (a, b) { return a.start - b.start; });
    taken.forEach(function (t) {
      if (negatedBefore(c, t.start)) {
        t.codes.forEach(function (code) { if (negated.indexOf(code) < 0) negated.push(code); });
        return;
      }
      found.push({ codes: t.codes, text: words.slice(t.start, t.start + t.len).join(" ") });
    });
    understand.negated = negated;
    return found;
  }

  /* ---------- nearest symptoms when nothing matched ---------- */
  function lev(a, b) {
    if (a === b) return 0;
    if (Math.abs(a.length - b.length) > 3) return 99;
    const prev = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 1; i <= a.length; i++) {
      let diag = prev[0];
      prev[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const tmp = prev[j];
        prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
        diag = tmp;
      }
    }
    return prev[b.length];
  }

  function similarity(a, b) {
    if (a === b) return 1;
    if (a.length >= 4 && b.length >= 4 && (a.indexOf(b) === 0 || b.indexOf(a) === 0)) return 0.82;
    if (Math.abs(a.length - b.length) > 3) return 0;
    return 1 - lev(a, b) / Math.max(a.length, b.length);
  }

  function nearest(text, limit, exclude) {
    const toks = tokensOf(text).map(canon).filter(function (t) { return t.length >= 3; });
    if (!toks.length) return [];
    const skip = exclude || [];
    const scored = [];
    Object.keys(VOCAB).forEach(function (code) {
      if (skip.indexOf(code) >= 0) return;
      let total = 0;
      toks.forEach(function (t) {
        let best = 0;
        VOCAB[code].forEach(function (v) {
          const s = similarity(t, v);
          if (s > best) best = s;
        });
        if (best >= 0.7) total += best;
      });
      if (total > 0) scored.push({ code: code, score: total / toks.length, terms: [] });
    });
    scored.sort(function (a, b) { return b.score - a.score; });
    return scored.filter(function (s) { return s.score >= 0.45; }).slice(0, limit || 3);
  }

  /* ---------- one call for the interface ---------- */
  const MAX_SUGGESTIONS = 5;

  /* kind: "match" (words understood), "near" (closest symptoms, nothing understood),
     "none". Suggestions are always for the person to tap: nothing is ever added here. */
  function suggest(text) {
    const found = understand(text);
    const out = [];
    const byCode = Object.create(null);
    found.forEach(function (m) {
      m.codes.forEach(function (code) {
        if (!byCode[code]) { byCode[code] = { code: code, terms: [] }; out.push(byCode[code]); }
        if (byCode[code].terms.indexOf(m.text) < 0) byCode[code].terms.push(m.text);
      });
    });
    if (out.length) return { kind: "match", suggestions: out.slice(0, MAX_SUGGESTIONS) };
    const negated = understand.negated || [];
    if (negated.length) return { kind: "none", suggestions: [] };
    const near = nearest(text, 3, negated);
    return { kind: near.length ? "near" : "none", suggestions: near };
  }

  /* A calm pointer to the warning-sign card, for wording that could describe an emergency.
     It never ticks anything and never changes the decision the engine makes. */
  const WARN_TOKENS = ["صدر", "chest", "اغماء", "فقدت", "تشنج", "نزيف", "شلل", "fainted", "seizure", "bleeding", "droop", "unconscious"];

  const WARN_PAIRS = [["ضيق", "نفس"], ["صعوبه", "تنفس"], ["short", "breath"], ["cant", "breathe"], ["cannot", "breathe"]];

  function mentionsWarning(text) {
    const toks = tokensOf(text).map(canon);
    const byToken = toks.some(function (t) {
      return WARN_TOKENS.some(function (w) { return t === w || (t.length > 3 && t.indexOf(w) === 0); });
    });
    if (byToken) return true;
    return WARN_PAIRS.some(function (pair) {
      return toks.some(function (t, i) { return t === pair[0] && toks[i + 1] === pair[1]; });
    });
  }

  global.SymptomMatchText = {
    LEXICON: LEXICON,
    normalize: normalize,
    canon: canon,
    understand: understand,
    nearest: nearest,
    suggest: suggest,
    mentionsWarning: mentionsWarning,
    MAX_SUGGESTIONS: MAX_SUGGESTIONS
  };
})(typeof window !== "undefined" ? window : globalThis);
