// Converts plain-English / Hinglish host commands into structured solver actions.
// Uses Amazon Bedrock when USE_BEDROCK=true on AWS, with a principled deterministic NLP pipeline always ready.

const FAMILY_SURNAMES = new Set([
  "sharma", "verma", "gupta", "mehta", "kapoor", "joshi",
  "patel", "singh", "agarwal", "malhotra", "tiwari", "bansal",
]);

const GENERIC_GUEST_PREFIXES = new Set([
  ...FAMILY_SURNAMES, "college", "office", "general", "bride", "groom",
]);

const NUMBER_WORDS = {
  one: 1, two: 2, both: 2, three: 3, four: 4,
  five: 5, six: 6, seven: 7, eight: 8,
};

// Longest/compound aliases matched FIRST so "mother_in_law" or "grandmother" never collides with "mother"
const EXISTING_VIP_ALIASES = [
  { regex: /\b(grandmother|grandma|dadi|nani)\b/gi, targetName: "Dadi (Kamla Devi)" },
  { regex: /\b(grandfather|grandpa|dadaji|dada|nanaji|nana)\b/gi, targetName: "Nanaji (Harish Sharma)" },
  { regex: /\b(grandchildren|grandkids|kids|children|bachhe)\b/gi, targetName: "Kids (Rohan & Ananya)" },
];

const SINGULAR_ROLES = [
  { regex: /\bmother_in_law\b/gi, name: "Mother-in-law", ageGroup: "senior", needsWarm: true },
  { regex: /\bfather_in_law\b/gi, name: "Father-in-law", ageGroup: "senior", needsWarm: true },
  { regex: /\bbrother_in_law\b/gi, name: "Brother-in-law", ageGroup: "adult", needsWarm: false },
  { regex: /\bsister_in_law\b/gi, name: "Sister-in-law", ageGroup: "adult", needsWarm: false },
  { regex: /\b(mom|mother|mummy|maa)\b/gi, name: "Mom", ageGroup: "senior", needsWarm: true },
  { regex: /\b(dad|father|papa)\b/gi, name: "Dad", ageGroup: "senior", needsWarm: true },
  { regex: /\bhusband\b/gi, name: "Husband", ageGroup: "adult", needsWarm: false },
  { regex: /\bwife\b/gi, name: "Wife", ageGroup: "adult", needsWarm: false },
  { regex: /\bson\b/gi, name: "Son 1", ageGroup: "adult", needsWarm: false },
  { regex: /\bdaughter\b/gi, name: "Daughter 1", ageGroup: "adult", needsWarm: false },
  { regex: /\bbrother\b/gi, name: "Brother 1", ageGroup: "adult", needsWarm: false },
  { regex: /\bsister\b/gi, name: "Sister 1", ageGroup: "adult", needsWarm: false },
  { regex: /\bnephew\b/gi, name: "Nephew 1", ageGroup: "adult", needsWarm: false },
  { regex: /\bniece\b/gi, name: "Niece 1", ageGroup: "adult", needsWarm: false },
  { regex: /\bcousin\b/gi, name: "Cousin 1", ageGroup: "adult", needsWarm: false },
  { regex: /\bgrandson\b/gi, name: "Grandson 1", ageGroup: "adult", needsWarm: false },
  { regex: /\bgranddaughter\b/gi, name: "Granddaughter 1", ageGroup: "adult", needsWarm: false },
  { regex: /\baunt(?:y)?\b/gi, name: "Aunt 1", ageGroup: "senior", needsWarm: true },
  { regex: /\buncle\b/gi, name: "Uncle 1", ageGroup: "senior", needsWarm: true },
];

const PLURAL_SINGULAR_MAP = {
  son: "Son", sons: "Son",
  daughter: "Daughter", daughters: "Daughter",
  brother: "Brother", brothers: "Brother",
  sister: "Sister", sisters: "Sister",
  nephew: "Nephew", nephews: "Nephew",
  niece: "Niece", nieces: "Niece",
  cousin: "Cousin", cousins: "Cousin",
  grandson: "Grandson", grandsons: "Grandson",
  granddaughter: "Granddaughter", granddaughters: "Granddaughter",
  friend: "Friend", friends: "Friend",
  uncle: "Uncle", uncles: "Uncle",
  aunt: "Aunt", aunts: "Aunt", aunty: "Aunt", aunties: "Aunt",
  boy: "Boy", boys: "Boy",
  girl: "Girl", girls: "Girl",
  brother_in_law: "Brother-in-law", brothers_in_law: "Brother-in-law",
  sister_in_law: "Sister-in-law", sisters_in_law: "Sister-in-law",
};

const STOP_WORDS = new Set([
  "keep", "seat", "put", "place", "move", "make", "give", "let", "please", "try",
  "together", "apart", "separate", "away", "from", "not", "same", "table", "tables",
  "with", "and", "or", "for", "to", "at", "in", "on", "near", "by", "a", "an", "the", "of",
  "warm", "heated", "heater", "heaters", "wheelchair", "vip", "elderly", "senior",
  "priority", "prioritize", "both", "all", "family", "members", "member", "guest", "guests",
  "their", "them", "his", "her", "also", "only", "just", "should", "must", "can", "into",
  "this", "that", "these", "those", "side", "seat", "seats", "zone",
  "aur", "ko", "ek", "saath", "rakho", "baithao", "baitho", "karo", "do", "paas", "pas", "mein", "par", "bhi", "nahi", "ke",
]);

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeHyphenRelations(text) {
  return text
    .replace(/\bmother[-\s]+in[-\s]+law\b/gi, "mother_in_law")
    .replace(/\bfather[-\s]+in[-\s]+law\b/gi, "father_in_law")
    .replace(/\bbrothers?[-\s]+in[-\s]+law\b/gi, (m) =>
      m.toLowerCase().startsWith("brothers") ? "brothers_in_law" : "brother_in_law"
    )
    .replace(/\bsisters?[-\s]+in[-\s]+law\b/gi, (m) =>
      m.toLowerCase().startsWith("sisters") ? "sisters_in_law" : "sister_in_law"
    );
}

/**
 * Extract existing + new guests cleanly without length-based hacks or family-surname leaks.
 */
function extractGuestEntities(rawText, guests) {
  let working = normalizeHyphenRelations(rawText).toLowerCase();
  const matchedIds = new Set();
  const existingGuests = [];
  const newGuests = [];
  const seenNewNames = new Set();

  const addExisting = (g) => {
    if (g && !matchedIds.has(g.id)) {
      matchedIds.add(g.id);
      existingGuests.push(g);
    }
  };

  const addNewOrReuse = (spec) => {
    const key = spec.name.toLowerCase();
    const found = guests.find((g) => g.name.toLowerCase() === key);
    if (found) {
      addExisting(found);
      return;
    }
    if (!seenNewNames.has(key)) {
      seenNewNames.add(key);
      newGuests.push(spec);
    }
  };

  // 1. Expand count + plural blood relation (e.g. "all four sons", "two sisters", "3 nephews")
  const pluralKeys = Object.keys(PLURAL_SINGULAR_MAP).join("|");
  const countRoleRegex = new RegExp(
    `\\b(?:all\\s+)?(one|two|both|three|four|five|six|seven|eight|\\d+)\\s+(${pluralKeys})\\b`,
    "gi"
  );
  working = working.replace(countRoleRegex, (_, rawNum, rawRole) => {
    const count = Math.max(1, Math.min(8, NUMBER_WORDS[rawNum] || parseInt(rawNum, 10) || 1));
    const singular = PLURAL_SINGULAR_MAP[rawRole.toLowerCase()];
    const isWarmSenior = singular === "Uncle" || singular === "Aunt";
    for (let i = 1; i <= count; i++) {
      addNewOrReuse({
        name: `${singular} ${i}`,
        ageGroup: isWarmSenior ? "senior" : "adult",
        needsWarm: isWarmSenior,
      });
    }
    return " ";
  });

  // 2. Match built-in VIP/family aliases (grandmother -> Dadi, grandfather -> Nanaji, kids -> Kids)
  for (const alias of EXISTING_VIP_ALIASES) {
    if (alias.regex.test(working)) {
      const found = guests.find((g) => g.name.toLowerCase() === alias.targetName.toLowerCase());
      addExisting(found);
      working = working.replace(alias.regex, " ");
    }
  }

  // 3. Match existing specific named guests (by full name or unique personal name, never generic surname)
  for (const g of guests) {
    const cleanFull = g.name.toLowerCase().replace(/[()]/g, "").trim();
    const firstWord = cleanFull.split(/\s+/)[0];

    const fullRe = new RegExp(`\\b${escapeRegex(cleanFull)}\\b`, "i");
    if (fullRe.test(working)) {
      addExisting(g);
      working = working.replace(fullRe, " ");
      continue;
    }

    // Match unique first name (e.g. "Suresh", "Rajesh", "Mausaji", "Buaji", "Mom", "Om")
    // Skip generic prefixes like "sharma", "verma", "college", "guest" so "Sharma family" won't match Member 1..6
    const isGenericPrefix =
      GENERIC_GUEST_PREFIXES.has(firstWord) ||
      /^(son|daughter|brother|sister|nephew|niece|cousin|friend|uncle|aunt|boy|girl|grandson|granddaughter)$/.test(firstWord);

    if (firstWord && firstWord.length >= 2 && !isGenericPrefix) {
      const firstRe = new RegExp(`\\b${escapeRegex(firstWord)}\\b`, "i");
      if (firstRe.test(working)) {
        addExisting(g);
        working = working.replace(firstRe, " ");
      }
    }
  }

  // 4. Match titled relatives BEFORE singular role words (e.g. "Mukesh Uncle", "Seema Aunty")
  const titledRegex = /\b([a-z]{2,16})\s+(uncle|aunt|aunty|ji|bhai|didi)\b/gi;
  working = working.replace(titledRegex, (_, person, title) => {
    const capPerson = person[0].toUpperCase() + person.slice(1).toLowerCase();
    const capTitle = title[0].toUpperCase() + title.slice(1).toLowerCase();
    const fullTitle = `${capPerson} ${capTitle}`;
    const alreadyMatched = existingGuests.some((g) =>
      new RegExp(`\\b${escapeRegex(person)}\\b`, "i").test(g.name)
    );
    if (!alreadyMatched) {
      addNewOrReuse({ name: fullTitle, ageGroup: "adult", needsWarm: false });
    }
    return " ";
  });

  // 5. Match singular blood-relation words (mother_in_law, mom, dad, sister, nephew, etc.)
  for (const sr of SINGULAR_ROLES) {
    if (sr.regex.test(working)) {
      addNewOrReuse({ name: sr.name, ageGroup: sr.ageGroup, needsWarm: sr.needsWarm });
      working = working.replace(sr.regex, " ");
    }
  }

  // 6. Fallback for remaining standalone personal names (e.g. "Anil", "Rohan", "Om", "Harshvardhan")
  const segments = working
    .replace(/[^a-z0-9,\s&]/g, " ")
    .split(/\s*(?:,|&|\band\b|\bwith\b|\baur\b)\s*/);

  for (const seg of segments) {
    const words = seg
      .trim()
      .split(/\s+/)
      .filter(
        (w) =>
          w.length >= 2 &&
          !STOP_WORDS.has(w) &&
          !FAMILY_SURNAMES.has(w) &&
          !/^\d+$/.test(w) &&
          !NUMBER_WORDS[w]
      );

    if (words.length === 1) {
      const w = words[0];
      const cap = w[0].toUpperCase() + w.slice(1);
      addNewOrReuse({ name: cap, ageGroup: "adult", needsWarm: false });
    }
  }

  return { existingGuests, newGuests };
}

function parseSingleClause(clauseText, guests) {
  const text = (clauseText || "").trim();
  const lower = text.toLowerCase();
  const actions = [];

  if (!text) return { actions, summary: "" };

  // 1. Heater count change: e.g. "only 4 heated tables", "2 tables with heater"
  const heaterMatch = lower.match(/(?:only|set|make|keep)?\s*(\d+)\s*(?:tables?\s*(?:with)?\s*heater|heated\s*tables?)/i);
  if (heaterMatch) {
    const count = Math.max(1, Math.min(38, parseInt(heaterMatch[1], 10)));
    actions.push({ type: "SET_HEATED_TABLES", count });
    return { actions, summary: `Heated tables set to ${count} (${count * 8} seats)` };
  }

  // 2. Late arrival family guests: e.g. "add 8 kapoor guests, 1 wheelchair"
  const rsvpMatch = lower.match(/(?:late\s*rsvp|add|arrived?)\s*(?:\+?\s*)?(\d+)\s*(?:new\s*)?([a-z]+)?\s*(?:guests?|family|members?)?/i);
  if (rsvpMatch) {
    const count = Math.max(1, Math.min(20, parseInt(rsvpMatch[1], 10)));
    const rawFamily = rsvpMatch[2] && !["new", "more", "late", "extra"].includes(rsvpMatch[2])
      ? rsvpMatch[2][0].toUpperCase() + rsvpMatch[2].slice(1)
      : "Kapoor";
    const wcMatch = lower.match(/(\d+)\s*wheelchair/i);
    const elderlyMatch = lower.match(/(\d+)\s*(?:elderly|grandparent|dadi|nana)/i);

    actions.push({
      type: "ADD_LATE_RSVP",
      count,
      family: rawFamily,
      wheelchairCount: wcMatch ? parseInt(wcMatch[1], 10) : lower.includes("wheelchair") ? 1 : 0,
      elderlyCount: elderlyMatch ? parseInt(elderlyMatch[1], 10) : lower.includes("elderly") ? 1 : 0,
    });
    return { actions, summary: `Adding +${count} ${rawFamily} guest(s)` };
  }

  const { existingGuests, newGuests } = extractGuestEntities(text, guests);
  const totalEntities = existingGuests.length + newGuests.length;
  const forceWarm = /\b(heater|heated|warm|garam|vip)\b/i.test(lower);
  const forceWheelchair = /\bwheelchair\b/i.test(lower);

  // 3. Separate / Rivalry rule: supports existing + newly named guests and 2+ people
  if (/\b(apart|separate|away from|not together|fight|rivalry|alag)\b/i.test(lower) && totalEntities >= 2) {
    const namesLabel = [...existingGuests.map((g) => g.name), ...newGuests.map((n) => n.name)].join(", ");
    actions.push({
      type: "MUST_APART_GROUP",
      guestIds: existingGuests.map((g) => g.id),
      newGuests,
      label: `Keep apart: ${namesLabel}`,
    });
  }

  // 4. Seat together / "X with Y" / Hinglish "ek saath baithao" grouping
  const hasTogetherIntent =
    /\b(together|same table|ek saath|saath|baithao|baitho|group)\b/i.test(lower) ||
    (totalEntities >= 2 && /\bwith\b/i.test(lower));

  if (hasTogetherIntent && actions.length === 0) {
    const foundFamily = [...FAMILY_SURNAMES].find((f) => new RegExp(`\\b${f}\\b`, "i").test(lower));

    if (totalEntities >= 2) {
      const namesLabel = [...existingGuests.map((g) => g.name), ...newGuests.map((n) => n.name)].join(", ");
      actions.push({
        type: "GROUP_TOGETHER",
        guestIds: existingGuests.map((g) => g.id),
        newGuests,
        forceWarm,
        forceWheelchair,
        label: `Seat together: ${namesLabel}`,
      });
    } else if (foundFamily) {
      const familyCap = foundFamily[0].toUpperCase() + foundFamily.slice(1);
      actions.push({
        type: "MUST_TOGETHER",
        family: familyCap,
        label: `Keep ${familyCap} family seated together`,
      });
    }
  }

  // 5. Standalone warmth / heater / wheelchair priority override
  if (/(heater|heated|warm|garam|vip|prioritize|priority|wheelchair|elderly)/i.test(lower) && actions.length === 0) {
    if (totalEntities > 0) {
      actions.push({
        type: "PRIORITIZE_ENTITIES",
        guestIds: existingGuests.map((g) => g.id),
        newGuests,
        needsWarm: true,
        needsWheelchair: forceWheelchair,
        label: `Host priority: ${[...existingGuests.map((g) => g.name), ...newGuests.map((n) => n.name)].join(", ")}`,
      });
    } else {
      const foundFamily = [...FAMILY_SURNAMES].find((f) => new RegExp(`\\b${f}\\b`, "i").test(lower));
      if (foundFamily) {
        const familyCap = foundFamily[0].toUpperCase() + foundFamily.slice(1);
        actions.push({
          type: "PRIORITIZE_FAMILY",
          family: familyCap,
          label: `Host priority: ${familyCap} family moved up for heated seats`,
        });
      }
    }
  }

  return {
    actions,
    summary: actions.map((a) => a.label || a.type).join(" • "),
  };
}

/**
 * Deterministic multi-constraint parser for instant, reliable live demos.
 */
export function parseHostCommandDeterministic(commandText, guests) {
  const text = (commandText || "").trim();
  if (!text) {
    return { actions: [], parserMode: "none", summary: "Empty command" };
  }

  const clauses = text
    .split(/(?:;|\.)\s*|\s*,?\s+(?:and\s+(?=(?:keep|seat|put|place|add|make|give|move|separate)\b)|also\s+|while\s+)/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const allActions = [];
  const summaries = [];
  for (const clause of clauses) {
    const res = parseSingleClause(clause, guests);
    allActions.push(...res.actions);
    if (res.summary) summaries.push(res.summary);
  }

  return {
    actions: allActions,
    parserMode: allActions.length > 0 ? "deterministic" : "unmatched",
    summary:
      allActions.length > 0
        ? summaries.join(" • ")
        : "Try: 'Keep Mausaji and Buaji apart, and seat Mom with all four sons together'",
  };
}

function validateBedrockActions(rawActions, guests) {
  if (!Array.isArray(rawActions)) return [];
  const validIds = new Set(guests.map((g) => g.id));
  const allowedTypes = new Set([
    "SET_HEATED_TABLES",
    "ADD_LATE_RSVP",
    "MUST_APART_GROUP",
    "MUST_TOGETHER",
    "GROUP_TOGETHER",
    "PRIORITIZE_ENTITIES",
    "PRIORITIZE_FAMILY",
  ]);

  const cleaned = [];
  for (const a of rawActions) {
    if (!a || !allowedTypes.has(a.type)) continue;
    const item = { ...a };
    if (Array.isArray(item.guestIds)) {
      item.guestIds = item.guestIds.filter((id) => validIds.has(id));
    }
    if (Array.isArray(item.newGuests)) {
      item.newGuests = item.newGuests
        .filter((ng) => ng && typeof ng.name === "string" && ng.name.trim().length > 0)
        .map((ng) => ({
          name: ng.name.trim(),
          ageGroup: ["elderly", "senior", "infant_family", "adult"].includes(ng.ageGroup)
            ? ng.ageGroup
            : "adult",
          needsWarm: Boolean(ng.needsWarm),
          needsWheelchair: Boolean(ng.needsWheelchair),
        }));
    }
    if (item.type === "SET_HEATED_TABLES") {
      item.count = Math.max(1, Math.min(38, parseInt(item.count, 10) || 12));
    }
    cleaned.push(item);
  }
  return cleaned;
}

/**
 * Main parser: uses Amazon Bedrock if USE_BEDROCK=true, falling back seamlessly to deterministic rules.
 */
export async function parseHostCommand(commandText, guests) {
  if (process.env.USE_BEDROCK === "true") {
    const modelId = process.env.BEDROCK_MODEL_ID || "apac.amazon.nova-lite-v1:0";
    try {
      const { BedrockRuntimeClient, ConverseCommand } = await import("@aws-sdk/client-bedrock-runtime");
      const bedrockClient = new BedrockRuntimeClient({});
      const namedGuests = guests
        .filter((g) => !g.name.includes("Guest ") && !g.name.includes("Member "))
        .slice(0, 35)
        .map((g) => `${g.id}:${g.name}(${g.family},${g.ageGroup})`)
        .join(", ");

      const prompt = `Convert this Indian wedding host instruction into strict JSON actions.
Existing named guests: ${namedGuests}
Instruction: "${commandText}"
Allowed action schemas:
- {"type":"SET_HEATED_TABLES","count":number}
- {"type":"ADD_LATE_RSVP","count":number,"family":string,"wheelchairCount":number,"elderlyCount":number}
- {"type":"GROUP_TOGETHER","guestIds":[string],"newGuests":[{"name":string,"ageGroup":"elderly|senior|infant_family|adult","needsWarm":boolean}],"forceWarm":boolean,"forceWheelchair":boolean,"label":string}
- {"type":"MUST_APART_GROUP","guestIds":[string],"newGuests":[{"name":string,"ageGroup":"adult","needsWarm":boolean}],"label":string}
- {"type":"MUST_TOGETHER","family":string,"label":string}
- {"type":"PRIORITIZE_ENTITIES","guestIds":[string],"newGuests":[{"name":string,"ageGroup":"senior|elderly|adult","needsWarm":true}],"needsWarm":true,"needsWheelchair":boolean,"label":string}
- {"type":"PRIORITIZE_FAMILY","family":string,"label":string}
Rules: Use existing guestIds when a guest or alias (grandmother->Dadi, grandfather->Nanaji, kids->Kids) matches. Only put truly new people in newGuests. Expand counts like "all four sons" into Son 1..Son 4, and "mom" into 1 Mom (ageGroup:"senior",needsWarm:true). For compound commands (e.g. "Keep A, B, C apart and seat A with four sons"), emit separate action objects for each clause using identical names.
Return ONLY valid JSON: {"actions":[...]}`;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      try {
        const res = await bedrockClient.send(
          new ConverseCommand({
            modelId,
            messages: [{ role: "user", content: [{ text: prompt }] }],
            inferenceConfig: { maxTokens: 350, temperature: 0 },
          }),
          { abortSignal: controller.signal }
        );
        const raw = res.output?.message?.content?.[0]?.text || "";
        const jsonMatch = raw.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          const validActions = validateBedrockActions(parsed.actions, guests);
          if (validActions.length > 0) {
            return {
              actions: validActions,
              parserMode: "bedrock",
              modelId,
              summary: validActions.map((a) => a.label || a.type).join(" • "),
            };
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Fall back cleanly so live demo never breaks on Bedrock throttling/permissions
    }
  }

  return parseHostCommandDeterministic(commandText, guests);
}
