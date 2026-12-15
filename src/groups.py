#!/usr/bin/env python3
"""Body-area grouping for the 590 BODHI-S symptom roots.

BODHI-S has no body-system field on symptoms, so this is a keyword classifier over the
SNOMED root names. It only drives how the chips are grouped in the interface; scoring
never uses it. Anything unmatched lands in "other", and build_bodhi.py prints the sizes
so a bad rule is visible.
"""
import re

RULES = [
    ("pregnancy", ["pregnan", "fetal", "placenta", "labour", "labor pain", "delivered", "miscarriage",
                   "abortion", "postpartum", "post partum", "lactation", "breastfeeding", "breast feeding",
                   "umbilical", "birth", "newborn", "infant", "bonding", "feeding problem", "menarche",
                   "menopause", "postmenopausal", "maternal"]),
    ("female", ["vagina", "vulval", "vulvar", "vulva", "menstru", "amenorrhea", "dysmenorrhea",
                "menorrhagia", "menometrorrhagia", "menorrhoea", "period", "ovarian", "uterus", "uterine", "cervix", "breast",
                "nipple", "areola", "galactorrhoea", "intermenstrual", "spotting", "douching", "libido"]),
    ("male", ["penis", "penile", "testic", "scrotal", "scrotum", "erection", "erectile", "ejaculat",
              "sperm", "foreskin", "hypospadias", "micropenis", "androlog", "prostate", "groin swelling", "testis",
              "gynaecomast", "gynecomast"]),
    ("urinary", ["urine", "urinary", "urination", "urinate", "micturition", "dysuria", "nocturia",
                 "oliguria", "polyuria", "bladder", "kidney", "renal", "urethra", "incontinen", "pyuria",
                 "enuresis"]),
    ("mental", ["mood", "anxiet", "anxious", "depress", "suicid", "harmful thought", "hallucinat",
                "delusion", "psychosis", "panic", "stress", "guilt", "worthless", "hopeless", "apath",
                "agitat", "aggress", "anger", "frustrat", "irritab", "interest", "pleasure", "euphoria",
                "behaviour", "behavior", "cognit", "concentrat", "memory", "forget", "confabul", "sleep",
                "insomnia", "somnolen", "drowsy", "nightmare", "narcolep", "social isolation", "self esteem",
                "learning", "educational", "decision", "distractib", "empty", "claustrophob", "fear",
                "delirium", "confusion", "confus", "crying"]),
    ("nerves", ["seizure", "convulsion", "paralys", "paresis", "numb", "paresthes", "tingl", "tremor",
                "ataxia", "imbalance", "gait", "dizz", "vertigo", "syncope", "faint", "unconscious",
                "aphasia", "dysphas", "dysarth", "speech", "speaking", "voice", "swallow", "dysphagia",
                "muscle weakness", "spastic", "rigid", "bradykines", "chorea", "myoclon", "hypokines",
                "hyperreflex", "areflex", "proprioception", "sensation", "coordination", "walking",
                "impaired mobility", "head bob", "micrographia", "nystagmus", "hydrophobia", "consciousness",
                "motion sickness",
                "frequent falls", "difficulty standing", "apraxia", "motor", "cataplexy", "tetany",
                "hypesthesia", "lhermitte", "coordination"]),
    ("head", ["headache", "head", "face", "facial", "jaw", "neck", "scalp", "occipital", "tempor", "frontal",
              "mastoid", "skull", "fontanelle"]),
    ("eyes", ["eye", "ocular", "vision", "visual", "pupil", "cornea", "corneal", "retina", "sclera",
              "conjunctiv", "eyelid", "lacrimal", "tear", "photophob", "glare", "squint", "ptosis",
              "nystagmus", "hemianopia", "diplopia", "presbyop", "myop", "halo", "blind", "glaucoma",
              "exophthalm", "hypopyon", "lagophthalm", "bitot", "blinking", "visual", "staring",
              "setting sun"]),
    ("ears", ["ear", "ears", "aural", "hearing", "tinnitus", "auricle", "pinna", "otalg", "vertigo", "meniere",
              "hyperacusis",
              "labyrinth", "tympan"]),
    ("nose", ["nasal", "nose", "sinus", "smell", "sneez", "rhin", "epistaxis", "anosmia"]),
    ("mouth", ["mouth", "oral", "tongue", "tooth", "teeth", "dental", "gum", "gums", "throat", "pharyn",
               "tonsil", "lip", "palate", "saliva", "drool", "chew", "trismus", "halitosis", "breath smells",
               "koplik", "aspiration", "uvula", "taste",
               "voice", "hoarse", "stridor", "uvula", "jaw pain"]),
    ("chest", ["cough", "sputum", "breath", "dyspn", "wheez", "chest", "lung", "pleur", "haemoptys", "tachypnea",
               "hemoptys", "cyanosis", "apnea", "snor", "hiccoug", "choking", "air hunger", "cyanosed"]),
    ("heart", ["palpitation", "heart", "cardiac", "tachycard", "bradycard", "blood pressure", "pulse",
               "claudicat", "oedema", "edema", "varicose", "veins", "bruit", "syncope"]),
    ("gut", ["abdom", "belly", "stomach", "gastric", "nausea", "vomit", "diarr", "constipat", "stool",
             "bowel", "rectal", "rectum", "anal", "anus", "haemorrhoid", "hemorrhoid", "heartburn",
             "indigestion", "burp", "flatulence", "bloat", "dyspep", "faeces", "feces", "encopresis",
             "tenesmus", "jaundice", "liver", "spleen", "hernia", "appendic", "colic", "regurgitat",
             "globus", "hiccough", "weight loss", "appetite", "satiety", "thirst", "swallow"]),
    ("skin", ["skin", "rash", "itch", "hair", "nail", "wound", "scar", "blister", "pimple", "acne",
              "pigment", "mole", "ulcer", "erythema", "purpura", "petechiae", "bruis", "lesion",
              "nodule", "plaque", "fissure", "wart", "xanthelasma", "vitiligo", "sweat", "hirsut",
              "alopecia", "dandruff", "scaly", "dry", "oily", "peeling", "eschar", "abscess", "boil",
              "cellulitis", "bunion", "callos", "corn", "cyst", "lipoma", "tag", "hives", "urticaria",
              "cyanosis", "pallor", "jaundice", "tattoo", "piercing", "acanthosis", "café", "cafe au lait",
              "hypertrichosis", "anhidrosis", "skin tag", "spots", "photosensitivity", "pruritus ani"]),
    ("muscles", ["joint", "muscle", "bone", "back", "spine", "spinal", "limb", "arm", "leg", "hand",
                 "foot", "feet", "finger", "toe", "thumb", "wrist", "elbow", "knee", "hip", "shoulder",
                 "ankle", "heel", "calf", "thigh", "buttock", "coccyx", "rib", "clavicle", "scapula",
                 "deformity", "stiff", "cramp", "crepitus", "fracture", "gait", "posture", "short stature",
                 "metatarsalgia",
                 "tall stature", "walking", "grip", "clubbing", "spur", "lordosis", "kyphosis"]),
    ("general", ["fever", "chill", "fatigue", "malaise", "weakness", "asthenia", "weight", "appetite",
                 "cachexia", "dehydration", "lymph", "lymphadenopathy", "mass", "lump", "swelling",
                 "pain", "tenderness", "oedema", "edema", "bleeding", "haemorrhage", "hemorrhage",
                 "thirst", "night sweats", "hypothermia", "shiver", "hot flushes", "immunocompromised",
                 "pallor", "cold extremities", "obesity", "cholesterol", "blood glucose", "intolerant",
                 "craving", "lethargy", "infertile", "allergic", "hump", "bossing", "satiety", "bloating"]),
]

GROUP_ORDER = ["general", "head", "eyes", "ears", "nose", "mouth", "chest", "heart", "gut",
               "urinary", "female", "male", "pregnancy", "skin", "muscles", "nerves", "mental", "other"]


SHORT = re.compile(r"^[a-z]{1,3}$")


def _hit(key, low):
    # short keys ("ear", "eye", "arm") must be whole words: "bearing" is not an ear
    if SHORT.match(key):
        return re.search(r"(^|[^a-z])" + re.escape(key) + r"($|[^a-z])", low) is not None
    return key in low


def group_of(name):
    low = name.lower()
    for group, keys in RULES:
        for k in keys:
            if _hit(k, low):
                return group
    return "other"
