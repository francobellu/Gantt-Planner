// src/utils/ganttEngine.ts
import {
  addDays,
  differenceInCalendarDays,
  format,
  isValid,
  parseISO,
  startOfDay
} from "date-fns";
import { es } from "date-fns/locale";

// src/types/gantt.ts
var DEFAULT_TICKET_TYPE_RULES = [
  { id: "DIGI", label: "DIGI", prefixes: ["DIGI"], color: "indigo", defaultEndMilestoneCode: "" },
  { id: "SCR", label: "SCR", prefixes: ["SCR", "HDEV"], color: "emerald", defaultEndMilestoneCode: "IOP" },
  { id: "SSM", label: "SSM", prefixes: ["SSM"], color: "amber", defaultEndMilestoneCode: "" }
];

// src/utils/releaseEngine.ts
import * as XLSX from "xlsx";
var RELEASE_MILESTONE_DEFINITIONS = [
  {
    id: "qg1",
    code: "QG1",
    name: "Sign off Release QG1",
    category: "SCOPE RELEASE",
    color: "cyan"
  },
  {
    id: "qg2",
    code: "QG2",
    name: "Sign off Release QG2",
    category: "SCOPE RELEASE",
    color: "cyan"
  },
  {
    id: "qg3",
    code: "QG3",
    name: "Sign off Release QG3",
    category: "SCOPE RELEASE",
    color: "cyan"
  },
  {
    id: "qg4",
    code: "QG4",
    name: "Sign Off Release QG4 Pruebas PT",
    category: "Entorno ACEP",
    color: "violet"
  },
  {
    id: "qg5",
    code: "QG5",
    name: "Sign off Release QG5 Pruebas VCP & UAT",
    category: "Entorno ACEP",
    color: "violet"
  },
  {
    id: "rc_ini",
    code: "RC INI",
    name: "Merge & Deploy RC - INI",
    category: "MERGE & DEPLOY RC",
    color: "slate"
  },
  {
    id: "rc_fin",
    code: "RC FIN",
    name: "Merge & Deploy RC - FIN",
    category: "MERGE & DEPLOY RC",
    color: "slate"
  },
  {
    id: "uat_ini",
    code: "UAT INI",
    name: "Entorno UAT - INI",
    category: "Entorno UAT",
    color: "indigo"
  },
  {
    id: "qg5_1_6",
    code: "QG5.1,6",
    name: "Sign off Release QG5.1 y QG6 Pruebas FAT",
    category: "Entorno UAT",
    color: "indigo"
  },
  {
    id: "pre_ini",
    code: "PREPRO INI",
    name: "Entorno PREPRO - INI",
    category: "Entorno PREPRO",
    color: "pink"
  },
  {
    id: "pre_fin",
    code: "PREPRO FIN",
    name: "Entorno PREPRO - FIN",
    category: "Entorno PREPRO",
    color: "pink"
  },
  {
    id: "qg7",
    code: "QG7",
    name: "Sign off Release QG7 Subida a 1L + P4",
    category: "PROD",
    color: "sky"
  },
  {
    id: "prod_1l",
    code: "1L",
    name: "PROD 1L",
    category: "PROD",
    color: "emerald"
  },
  {
    id: "qg8",
    code: "QG8",
    name: "Sign off Release QG8",
    category: "PROD",
    color: "emerald"
  },
  {
    id: "iop",
    code: "IOP",
    name: "PROD IOP",
    category: "PROD",
    color: "lime"
  },
  {
    id: "qg9",
    code: "QG9",
    name: "Signoff Release QG9",
    category: "QG9",
    color: "amber"
  }
];
function parseDmyToIso(dmy) {
  if (!dmy || typeof dmy !== "string") return "";
  const match = dmy.trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (!match) return "";
  const day = match[1].padStart(2, "0");
  const month = match[2].padStart(2, "0");
  const year = match[3];
  return `${year}-${month}-${day}`;
}
var RAW_DEFAULT_RELEASES_DATA = [
  {
    code: "T_26.12.1",
    month: "DICIEMBRE",
    year: 2026,
    dates: {
      qg1: "05/10/2026",
      qg2: "12/10/2026",
      qg3: "19/10/2026",
      qg4: "30/10/2026",
      qg5: "13/11/2026",
      rc_ini: "16/11/2026",
      rc_fin: "19/11/2026",
      uat_ini: "20/11/2026",
      qg5_1_6: "02/12/2026",
      pre_ini: "03/12/2026",
      pre_fin: "04/12/2026",
      qg7: "03/12/2026",
      prod_1l: "06/12/2026",
      qg8: "10/12/2026",
      iop: "12/12/2026",
      qg9: "25/12/2026"
    }
  },
  {
    code: "T_27.1.1",
    month: "ENERO",
    year: 2027,
    dates: {
      qg1: "04/11/2026",
      qg2: "11/11/2026",
      qg3: "18/11/2026",
      qg4: "02/12/2026",
      qg5: "16/12/2026",
      rc_ini: "17/12/2026",
      rc_fin: "22/12/2026",
      uat_ini: "23/12/2026",
      qg5_1_6: "05/01/2027",
      pre_ini: "07/01/2027",
      pre_fin: "08/01/2027",
      qg7: "07/01/2027",
      prod_1l: "10/01/2027",
      qg8: "14/01/2027",
      iop: "16/01/2027",
      qg9: "29/01/2027"
    }
  },
  {
    code: "T_27.2.1",
    month: "FEBRERO",
    year: 2027,
    dates: {
      qg1: "30/11/2026",
      qg2: "07/12/2026",
      qg3: "15/12/2026",
      qg4: "30/12/2026",
      qg5: "15/01/2027",
      rc_ini: "18/01/2027",
      rc_fin: "21/01/2027",
      uat_ini: "22/01/2027",
      qg5_1_6: "03/02/2027",
      pre_ini: "04/02/2027",
      pre_fin: "05/02/2027",
      qg7: "04/02/2027",
      prod_1l: "07/02/2027",
      qg8: "12/02/2027",
      iop: "13/02/2027",
      qg9: "26/02/2027"
    }
  },
  {
    code: "T_27.3.1",
    month: "MARZO",
    year: 2027,
    dates: {
      qg1: "30/12/2026",
      qg2: "08/01/2027",
      qg3: "15/01/2027",
      qg4: "29/01/2027",
      qg5: "12/02/2027",
      rc_ini: "15/02/2027",
      rc_fin: "18/02/2027",
      uat_ini: "19/02/2027",
      qg5_1_6: "03/03/2027",
      pre_ini: "04/03/2027",
      pre_fin: "05/03/2027",
      qg7: "04/03/2027",
      prod_1l: "07/03/2027",
      qg8: "12/03/2027",
      iop: "13/03/2027",
      qg9: "30/03/2027"
    }
  },
  {
    code: "T_27.4.1",
    month: "ABRIL",
    year: 2027,
    dates: {
      qg1: "29/01/2027",
      qg2: "05/02/2027",
      qg3: "12/02/2027",
      qg4: "26/02/2027",
      qg5: "12/03/2027",
      rc_ini: "15/03/2027",
      rc_fin: "18/03/2027",
      uat_ini: "19/03/2027",
      qg5_1_6: "02/04/2027",
      pre_ini: "08/04/2027",
      pre_fin: "09/04/2027",
      qg7: "08/04/2027",
      prod_1l: "11/04/2027",
      qg8: "16/04/2027",
      iop: "17/04/2027",
      qg9: "30/04/2027"
    }
  },
  {
    code: "T_27.5.1",
    month: "MAYO",
    year: 2027,
    dates: {
      qg1: "03/03/2027",
      qg2: "10/03/2027",
      qg3: "17/03/2027",
      qg4: "02/04/2027",
      qg5: "16/04/2027",
      rc_ini: "19/04/2027",
      rc_fin: "22/04/2027",
      uat_ini: "23/04/2027",
      qg5_1_6: "05/05/2027",
      pre_ini: "06/05/2027",
      pre_fin: "07/05/2027",
      qg7: "06/05/2027",
      prod_1l: "09/05/2027",
      qg8: "14/05/2027",
      iop: "15/05/2027",
      qg9: "28/05/2027"
    }
  },
  {
    code: "T_27.6.1",
    month: "JUNIO",
    year: 2027,
    dates: {
      qg1: "02/04/2027",
      qg2: "09/04/2027",
      qg3: "16/04/2027",
      qg4: "30/04/2027",
      qg5: "14/05/2027",
      rc_ini: "17/05/2027",
      rc_fin: "20/05/2027",
      uat_ini: "21/05/2027",
      qg5_1_6: "02/06/2027",
      pre_ini: "03/06/2027",
      pre_fin: "04/06/2027",
      qg7: "03/06/2027",
      prod_1l: "06/06/2027",
      qg8: "11/06/2027",
      iop: "12/06/2027",
      qg9: "28/06/2027"
    }
  },
  {
    code: "T_27.7.1",
    month: "JULIO",
    year: 2027,
    dates: {
      qg1: "06/05/2027",
      qg2: "13/05/2027",
      qg3: "20/05/2027",
      qg4: "03/06/2027",
      qg5: "17/06/2027",
      rc_ini: "18/06/2027",
      rc_fin: "23/06/2027",
      uat_ini: "25/06/2027",
      qg5_1_6: "07/07/2027",
      pre_ini: "08/07/2027",
      pre_fin: "09/07/2027",
      qg7: "08/07/2027",
      prod_1l: "11/07/2027",
      qg8: "16/07/2027",
      iop: "17/07/2027",
      qg9: "30/07/2027"
    }
  },
  {
    code: "T_27.8.1",
    month: "AGOSTO",
    year: 2027,
    dates: {}
  },
  {
    code: "T_27.9.1",
    month: "SEPTIEMBRE",
    year: 2027,
    dates: {
      qg1: "02/07/2027",
      qg2: "09/07/2027",
      qg3: "16/07/2027",
      qg4: "30/07/2027",
      qg5: "13/08/2027",
      rc_ini: "16/08/2027",
      rc_fin: "19/08/2027",
      uat_ini: "20/08/2027",
      qg5_1_6: "01/09/2027",
      pre_ini: "02/09/2027",
      pre_fin: "03/09/2027",
      qg7: "03/09/2027",
      prod_1l: "06/09/2027",
      qg8: "10/09/2027",
      iop: "12/09/2027",
      qg9: "24/09/2027"
    }
  },
  {
    code: "T_27.10.1",
    month: "OCTUBRE",
    year: 2027,
    dates: {
      qg1: "06/08/2027",
      qg2: "13/08/2027",
      qg3: "20/08/2027",
      qg4: "03/09/2027",
      qg5: "17/09/2027",
      rc_ini: "20/09/2027",
      rc_fin: "23/09/2027",
      uat_ini: "24/09/2027",
      qg5_1_6: "06/10/2027",
      pre_ini: "07/10/2027",
      pre_fin: "08/10/2027",
      qg7: "07/10/2027",
      prod_1l: "10/10/2027",
      qg8: "14/10/2027",
      iop: "16/10/2027",
      qg9: "29/10/2027"
    }
  },
  {
    code: "T_27.11.1",
    month: "NOVIEMBRE",
    year: 2027,
    dates: {
      qg1: "01/09/2027",
      qg2: "08/09/2027",
      qg3: "15/09/2027",
      qg4: "29/09/2027",
      qg5: "14/10/2027",
      rc_ini: "15/10/2027",
      rc_fin: "20/10/2027",
      uat_ini: "21/10/2027",
      qg5_1_6: "03/11/2027",
      pre_ini: "04/11/2027",
      pre_fin: "05/11/2027",
      qg7: "04/11/2027",
      prod_1l: "07/11/2027",
      qg8: "11/11/2027",
      iop: "13/11/2027",
      qg9: "26/11/2027"
    }
  },
  {
    code: "T_27.12.1",
    month: "DICIEMBRE",
    year: 2027,
    dates: {
      qg1: "30/09/2027",
      qg2: "07/10/2027",
      qg3: "15/10/2027",
      qg4: "28/10/2027",
      qg5: "12/11/2027",
      rc_ini: "15/11/2027",
      rc_fin: "18/11/2027",
      uat_ini: "19/11/2027",
      qg5_1_6: "01/12/2027",
      pre_ini: "02/12/2027",
      pre_fin: "03/12/2027",
      qg7: "02/12/2027",
      prod_1l: "05/12/2027",
      qg8: "09/12/2027",
      iop: "11/12/2027",
      qg9: "24/12/2027"
    }
  },
  {
    code: "T_28.1.1",
    month: "ENERO +1",
    year: 2028,
    dates: {
      qg1: "02/11/2027",
      qg2: "09/11/2027",
      qg3: "16/11/2027",
      qg4: "30/11/2027",
      qg5: "16/12/2027",
      rc_ini: "17/12/2027",
      rc_fin: "22/12/2027",
      uat_ini: "23/12/2027",
      qg5_1_6: "04/01/2028",
      pre_ini: "05/01/2028",
      pre_fin: "07/01/2028",
      qg7: "06/01/2028",
      prod_1l: "09/01/2028",
      qg8: "13/01/2028",
      iop: "15/01/2028",
      qg9: "28/01/2028"
    }
  }
];
var RELEASE_COLOR_CYCLE = [
  "indigo",
  "blue",
  "teal",
  "emerald",
  "violet",
  "cyan",
  "amber",
  "orange",
  "pink",
  "slate",
  "sky"
];
function getPredefinedReleases() {
  return RAW_DEFAULT_RELEASES_DATA.map((row, idx) => {
    const releaseId = `rel-${row.code.toLowerCase().replace(/[^a-z0-9]/g, "-")}`;
    const name = `${row.code} ${row.month} ${row.year}`;
    const color = RELEASE_COLOR_CYCLE[idx % RELEASE_COLOR_CYCLE.length];
    const milestones = [];
    for (const def of RELEASE_MILESTONE_DEFINITIONS) {
      const dmy = row.dates[def.id];
      const iso = parseDmyToIso(dmy);
      if (iso) {
        milestones.push({
          id: `${releaseId}-${def.id}`,
          key: def.id,
          code: def.code,
          name: def.name,
          category: def.category,
          date: iso,
          color: def.color
        });
      }
    }
    return {
      id: releaseId,
      code: row.code,
      name,
      month: row.month,
      year: row.year,
      color,
      milestones,
      projectIds: []
    };
  });
}
var DEFAULT_PREDEFINED_RELEASES = getPredefinedReleases();

// src/utils/ganttEngine.ts
var VALID_COLORS = /* @__PURE__ */ new Set([
  "indigo",
  "blue",
  "emerald",
  "amber",
  "rose",
  "violet",
  "cyan",
  "teal",
  "orange",
  "pink",
  "slate",
  "sky",
  "lime"
]);
function getTeamColor(teamName) {
  if (!teamName || !teamName.trim()) {
    return "indigo";
  }
  const clean = teamName.trim().toLowerCase();
  if (/\b(qa|test|testing|calidad|pruebas|tester|qa lead)\b/.test(clean) || clean.includes("qa")) {
    return "cyan";
  }
  if (/\b(front|frontend|front-end|ui|ux|design|diseño|web)\b/.test(clean)) {
    return "violet";
  }
  if (/\b(back|backend|back-end|api|core|server|servicios|datos|db|database|dba)\b/.test(clean)) {
    return "blue";
  }
  if (/\b(devops|infra|infrastructure|cloud|sre|ops|sysadmin|sistemas|plataforma)\b/.test(clean)) {
    return "emerald";
  }
  if (/\b(pm|product|producto|lead|gestion|gestión|scrum|manager|owner|dirección|direccion)\b/.test(clean)) {
    return "amber";
  }
  if (/\b(sec|security|seguridad|ciso|audit|legal)\b/.test(clean)) {
    return "rose";
  }
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = hash * 31 + clean.charCodeAt(i) >>> 0;
  }
  const vividPalette = ["cyan", "violet", "blue", "emerald", "amber", "rose"];
  return vividPalette[hash % vividPalette.length];
}
function getItemEffectiveColor(item) {
  if (item.type === "milestone") {
    return item.color || "amber";
  }
  if (item.customColor && item.color && VALID_COLORS.has(item.color)) {
    return item.color;
  }
  if (item.color && item.color !== "indigo" && VALID_COLORS.has(item.color)) {
    return item.color;
  }
  if (item.assignee && item.assignee.trim()) {
    return getTeamColor(item.assignee);
  }
  return item.color && VALID_COLORS.has(item.color) ? item.color : "indigo";
}
function extractTicketCode(name) {
  if (!name) return void 0;
  const match = name.match(/\b([A-Z]{2,10})\s*-\s*(\d+)\b/);
  if (!match) return void 0;
  return `${match[1]}-${match[2]}`;
}
function detectElementTicketType(name, rules = DEFAULT_TICKET_TYPE_RULES) {
  if (!name) return null;
  const trimmed = name.trim();
  if (!trimmed) return null;
  for (const rule of rules) {
    for (const prefix of rule.prefixes) {
      if (!prefix) continue;
      const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`^${escaped}(?=[\\s\\-_:]|\\d|$)`, "i");
      if (re.test(trimmed)) {
        return rule.label;
      }
    }
  }
  return null;
}

// src/utils/notesEngine.ts
function decodeHtmlEntities(input) {
  return input.replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&#(\d+);/g, (_, dec) => {
    const code = Number(dec);
    return Number.isFinite(code) ? String.fromCodePoint(code) : "";
  }).replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
    const code = parseInt(hex, 16);
    return Number.isFinite(code) ? String.fromCodePoint(code) : "";
  });
}
var VOID_HTML_TAGS = /* @__PURE__ */ new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr"
]);
function parseHtmlAttrs(rawAttrs) {
  const attrs = {};
  const attrRegex = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = attrRegex.exec(rawAttrs)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? "";
    attrs[key] = decodeHtmlEntities(val);
  }
  return attrs;
}
function parseHtmlToAst(html) {
  const root = { kind: "element", tag: "root", attrs: {}, text: "", children: [] };
  const stack = [root];
  const tokenRegex = /<!--[\s\S]*?-->|<\/?[a-zA-Z][a-zA-Z0-9:-]*(?:\s+(?:[^"'<>]|"[^"]*"|'[^']*')*)?\s*\/?>|[^<]+|</g;
  let match;
  while ((match = tokenRegex.exec(html)) !== null) {
    const token = match[0];
    if (token.startsWith("<!--")) continue;
    if (token.startsWith("</")) {
      const closeTag = token.slice(2, -1).trim().toLowerCase();
      for (let i = stack.length - 1; i >= 1; i -= 1) {
        if (stack[i].tag === closeTag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    if (token.startsWith("<") && token.endsWith(">") && token.length > 2) {
      const selfClosing = token.endsWith("/>");
      const inner = token.slice(1, selfClosing ? -2 : -1).trim();
      const spaceIdx = inner.search(/\s/);
      const tag = (spaceIdx === -1 ? inner : inner.slice(0, spaceIdx)).toLowerCase();
      const rawAttrs = spaceIdx === -1 ? "" : inner.slice(spaceIdx + 1);
      const el = {
        kind: "element",
        tag,
        attrs: parseHtmlAttrs(rawAttrs),
        text: "",
        children: []
      };
      stack[stack.length - 1].children.push(el);
      if (!selfClosing && !VOID_HTML_TAGS.has(tag)) {
        stack.push(el);
      }
      continue;
    }
    const decoded = decodeHtmlEntities(token);
    if (decoded) {
      stack[stack.length - 1].children.push({
        kind: "text",
        tag: "",
        attrs: {},
        text: decoded,
        children: []
      });
    }
  }
  return root;
}
function collectNodeText(node, skipCheckLabels = true) {
  if (node.kind === "text") return node.text;
  if (skipCheckLabels && (node.tag === "label" || node.tag === "input")) {
    return "";
  }
  if (node.tag === "br") return "\n";
  if (node.tag === "span" && node.attrs["data-type"] === "gantt-mention") {
    const code = (node.attrs["data-code"] || "").trim();
    const label = (node.attrs["data-label"] || "").trim() || node.children.map((c) => collectNodeText(c)).join("");
    return code ? `@${code} ${label}` : `@${label}`;
  }
  const inner = node.children.map((c) => collectNodeText(c, skipCheckLabels)).join("");
  if (node.tag === "p" || node.tag === "h1" || node.tag === "h2" || node.tag === "h3" || node.tag === "h4" || node.tag === "h5" || node.tag === "h6" || node.tag === "li" || node.tag === "tr" || node.tag === "div" || node.tag === "details" || node.tag === "summary" || node.tag === "blockquote" || node.tag === "pre") {
    return inner + "\n";
  }
  if (node.tag === "td" || node.tag === "th") {
    return inner.trim() + " ";
  }
  return inner;
}
function extractPlainTextFromNoteHtml(html) {
  if (!html) return "";
  const ast = parseHtmlToAst(html);
  return collectNodeText(ast).replace(/\u00a0/g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
function getLinkedEntityLookupKey(entityType, entityId) {
  return `${entityType}:${entityId}`;
}
function buildLinkedNoteLookupMap(notes) {
  const map = /* @__PURE__ */ new Map();
  for (const n of notes) {
    map.set(n.id, n);
    if (n.linkedEntity) {
      map.set(getLinkedEntityLookupKey(n.linkedEntity.entityType, n.linkedEntity.entityId), n);
    }
  }
  return map;
}
function resolveLinkedNoteForEntity(notesOrMap, entityType, entityId, linkedNoteId) {
  if (!notesOrMap) return void 0;
  const isOwnedByOtherEntity = (note) => Boolean(
    note.linkedEntity && (note.linkedEntity.entityType !== entityType || note.linkedEntity.entityId !== entityId)
  );
  if (notesOrMap instanceof Map) {
    if (linkedNoteId) {
      const byId = notesOrMap.get(linkedNoteId);
      if (byId && !isOwnedByOtherEntity(byId)) return byId;
    }
    return notesOrMap.get(getLinkedEntityLookupKey(entityType, entityId));
  }
  if (linkedNoteId) {
    const byId = notesOrMap.find((n) => n.id === linkedNoteId);
    if (byId && !isOwnedByOtherEntity(byId)) return byId;
  }
  return notesOrMap.find(
    (n) => n.linkedEntity?.entityType === entityType && n.linkedEntity?.entityId === entityId
  );
}

// src/utils/universalSearchEngine.ts
var ALL_UNIVERSAL_SEARCH_CATEGORIES = [
  "planning",
  "notes",
  "calendar"
];
function toggleUniversalSearchCategory(current, target) {
  const uniqueCurrent = ALL_UNIVERSAL_SEARCH_CATEGORIES.filter((c) => current.includes(c));
  if (target === "all") {
    const allEnabled = uniqueCurrent.length === ALL_UNIVERSAL_SEARCH_CATEGORIES.length;
    return allEnabled ? [] : [...ALL_UNIVERSAL_SEARCH_CATEGORIES];
  }
  if (uniqueCurrent.includes(target)) {
    return uniqueCurrent.filter((c) => c !== target);
  }
  return ALL_UNIVERSAL_SEARCH_CATEGORIES.filter((c) => c === target || uniqueCurrent.includes(c));
}
function normalizeWithIndexMap(input) {
  let normalized = "";
  const origIndexForNorm = [];
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const stripped = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    for (let j = 0; j < stripped.length; j += 1) {
      normalized += stripped[j];
      origIndexForNorm.push(i);
    }
  }
  return { normalized, origIndexForNorm };
}
function normalizeSearchText(input) {
  return input.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
function tokenizeBooleanQuery(rawQuery) {
  const tokens = [];
  let i = 0;
  let unclosedQuote = false;
  const len = rawQuery.length;
  while (i < len) {
    const ch = rawQuery[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === "(") {
      tokens.push({ kind: "LPAREN" });
      i += 1;
      continue;
    }
    if (ch === ")") {
      tokens.push({ kind: "RPAREN" });
      i += 1;
      continue;
    }
    if (ch === '"') {
      i += 1;
      let phrase = "";
      while (i < len && rawQuery[i] !== '"') {
        phrase += rawQuery[i];
        i += 1;
      }
      if (i < len && rawQuery[i] === '"') {
        i += 1;
      } else {
        unclosedQuote = true;
      }
      const trimmed = phrase.trim();
      if (trimmed) {
        tokens.push({ kind: "TERM", raw: trimmed, exactPhrase: true });
      }
      continue;
    }
    if (ch === "-" && i + 1 < len && !/\s/.test(rawQuery[i + 1])) {
      tokens.push({ kind: "NOT" });
      i += 1;
      continue;
    }
    let word = "";
    while (i < len && !/[\s()"]/.test(rawQuery[i])) {
      word += rawQuery[i];
      i += 1;
    }
    if (!word) continue;
    if (word === "AND" || word === "&&") {
      tokens.push({ kind: "AND" });
    } else if (word === "OR" || word === "||") {
      tokens.push({ kind: "OR" });
    } else if (word === "NOT") {
      tokens.push({ kind: "NOT" });
    } else {
      tokens.push({ kind: "TERM", raw: word, exactPhrase: false });
    }
  }
  return { tokens, unclosedQuote };
}
function parseBooleanSearchQuery(rawQuery) {
  const raw = rawQuery || "";
  const { tokens, unclosedQuote } = tokenizeBooleanQuery(raw);
  if (tokens.length === 0) {
    return {
      raw,
      ast: null,
      positiveTerms: [],
      hasBooleanOperators: false,
      hasExactPhrase: false,
      hasNegation: false,
      ...unclosedQuote ? { warning: "Comillas sin cerrar" } : {}
    };
  }
  let pos = 0;
  let unclosedParen = false;
  let hasBooleanOperators = false;
  let hasExactPhrase = false;
  let hasNegation = false;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];
  const parseOr = () => {
    let left = parseAnd();
    while (peek()?.kind === "OR") {
      consume();
      hasBooleanOperators = true;
      const right = parseAnd();
      if (left && right) {
        left = { type: "or", left, right };
      } else if (right) {
        left = right;
      }
    }
    return left;
  };
  const canStartPrimary = (tok) => Boolean(tok && (tok.kind === "TERM" || tok.kind === "NOT" || tok.kind === "LPAREN"));
  const parseAnd = () => {
    let left = parseNot();
    while (true) {
      if (peek()?.kind === "AND") {
        consume();
        hasBooleanOperators = true;
        const right = parseNot();
        if (left && right) {
          left = { type: "and", left, right };
        } else if (right) {
          left = right;
        }
      } else if (canStartPrimary(peek())) {
        const right = parseNot();
        if (left && right) {
          left = { type: "and", left, right };
        } else if (right) {
          left = right;
        }
      } else {
        break;
      }
    }
    return left;
  };
  const parseNot = () => {
    if (peek()?.kind === "NOT") {
      consume();
      hasNegation = true;
      const operand = parseNot();
      if (!operand) return null;
      return { type: "not", operand };
    }
    return parsePrimary();
  };
  const parsePrimary = () => {
    const tok = peek();
    if (!tok) return null;
    if (tok.kind === "LPAREN") {
      consume();
      const inner = parseOr();
      if (peek()?.kind === "RPAREN") {
        consume();
      } else {
        unclosedParen = true;
      }
      return inner;
    }
    if (tok.kind === "TERM") {
      consume();
      const normalized = normalizeSearchText(tok.raw);
      if (!normalized) return null;
      if (tok.exactPhrase) hasExactPhrase = true;
      return {
        type: "term",
        raw: tok.raw,
        normalized,
        exactPhrase: tok.exactPhrase
      };
    }
    consume();
    return null;
  };
  const ast = parseOr();
  const seen = /* @__PURE__ */ new Set();
  const positiveTerms = [];
  const collectPositive = (node, negated) => {
    if (!node) return;
    if (node.type === "not") {
      collectPositive(node.operand, !negated);
      return;
    }
    if (node.type === "and" || node.type === "or") {
      collectPositive(node.left, negated);
      collectPositive(node.right, negated);
      return;
    }
    if (!negated) {
      const key = `${node.exactPhrase ? "P:" : "T:"}${node.normalized}`;
      if (!seen.has(key)) {
        seen.add(key);
        positiveTerms.push({
          raw: node.raw,
          normalized: node.normalized,
          exactPhrase: node.exactPhrase
        });
      }
    }
  };
  collectPositive(ast, false);
  const warning = unclosedQuote ? "Comillas sin cerrar" : unclosedParen ? "Par\xE9ntesis sin cerrar" : void 0;
  return {
    raw,
    ast,
    positiveTerms,
    hasBooleanOperators,
    hasExactPhrase,
    hasNegation,
    ...warning ? { warning } : {}
  };
}
function evaluateAstOnText(node, normalizedText) {
  switch (node.type) {
    case "term":
      return normalizedText.includes(node.normalized);
    case "and":
      return evaluateAstOnText(node.left, normalizedText) && evaluateAstOnText(node.right, normalizedText);
    case "or":
      return evaluateAstOnText(node.left, normalizedText) || evaluateAstOnText(node.right, normalizedText);
    case "not":
      return !evaluateAstOnText(node.operand, normalizedText);
  }
}
function matchesBooleanSearchQuery(rawText, rawQuery) {
  const trimmed = rawQuery.trim();
  if (!trimmed) return false;
  const parsed = parseBooleanSearchQuery(trimmed);
  if (!parsed.ast) return false;
  return evaluateAstOnText(parsed.ast, normalizeSearchText(rawText));
}
function findTextMatchesForTerms(text, positiveTerms) {
  if (!text || positiveTerms.length === 0) return [];
  const { normalized, origIndexForNorm } = normalizeWithIndexMap(text);
  if (!normalized) return [];
  const sortedTerms = [...positiveTerms].sort(
    (a, b) => b.normalized.length - a.normalized.length
  );
  const rawRanges = [];
  for (const term of sortedTerms) {
    const needle = term.normalized;
    if (!needle) continue;
    let searchFrom = 0;
    while (searchFrom <= normalized.length - needle.length) {
      const idx = normalized.indexOf(needle, searchFrom);
      if (idx === -1) break;
      const origStart = origIndexForNorm[idx];
      const lastNormIdx = idx + needle.length - 1;
      const origEnd = lastNormIdx + 1 < origIndexForNorm.length ? origIndexForNorm[lastNormIdx + 1] : text.length;
      if (origEnd > origStart) {
        rawRanges.push({ start: origStart, end: origEnd, term: term.raw });
      }
      searchFrom = idx + needle.length;
    }
  }
  if (rawRanges.length === 0) return [];
  rawRanges.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged = [];
  for (const r of rawRanges) {
    const prev = merged[merged.length - 1];
    if (!prev || r.start >= prev.end) {
      merged.push(r);
    }
  }
  return merged;
}
function buildUniversalSearchIndex(params) {
  const { releases, projects, items, notes, calendarEntries } = params;
  const linkedMap = buildLinkedNoteLookupMap(notes);
  const releaseById = new Map(releases.map((r) => [r.id, r]));
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const consumedNoteIds = /* @__PURE__ */ new Set();
  const docs = [];
  const makeDoc = (partial) => {
    const hashTagsMeta = (partial.metadataFields || []).filter((m) => m.label === "Tags" && m.value.trim().length > 0).map((m) => m.value).join(" ");
    const searchableText = [
      partial.code || "",
      partial.title,
      partial.bodyPlainText,
      hashTagsMeta
    ].filter(Boolean).join("\n");
    return {
      ...partial,
      searchableText,
      normalizedSearchable: normalizeSearchText(searchableText),
      normalizedTitle: normalizeSearchText(`${partial.code || ""} ${partial.title}`)
    };
  };
  for (const rel of releases) {
    const linkedNote = resolveLinkedNoteForEntity(linkedMap, "release", rel.id, rel.linkedNoteId);
    if (linkedNote) consumedNoteIds.add(linkedNote.id);
    const notePlain = linkedNote ? extractPlainTextFromNoteHtml(linkedNote.contentHtml) : "";
    const meta = [{ label: "C\xF3digo", value: rel.code }];
    if (rel.milestones?.length) {
      meta.push({
        label: "Hitos",
        value: rel.milestones.map((m) => `${m.code || m.name} (${m.date})`).join(", ")
      });
    }
    if (linkedNote?.tags?.length) {
      meta.push({ label: "Tags", value: linkedNote.tags.map((t) => `#${t}`).join(" ") });
    }
    docs.push(
      makeDoc({
        id: `rel:${rel.id}`,
        source: "release",
        category: "planning",
        entityId: rel.id,
        linkedNoteId: linkedNote?.id,
        title: rel.name || rel.code,
        code: rel.code,
        subtitle: linkedNote ? "Release \xB7 Con nota de seguimiento" : "Release",
        color: rel.color,
        updatedAt: linkedNote?.updatedAt,
        bodyPlainText: notePlain,
        previewHtml: linkedNote?.contentHtml,
        metadataFields: meta
      })
    );
  }
  projects.forEach((proj, idx) => {
    const linkedNote = resolveLinkedNoteForEntity(linkedMap, "project", proj.id, proj.linkedNoteId);
    if (linkedNote) consumedNoteIds.add(linkedNote.id);
    const notePlain = linkedNote ? extractPlainTextFromNoteHtml(linkedNote.contentHtml) : "";
    const ticket = extractTicketCode(proj.name);
    const code = ticket || `P${proj.projectIndex ?? idx + 1}`;
    const rel = proj.releaseId ? releaseById.get(proj.releaseId) : void 0;
    const meta = [];
    const projTicketType = detectElementTicketType(proj.name);
    if (projTicketType) meta.push({ label: "Tipo Ticket", value: projTicketType });
    if (rel) meta.push({ label: "Release", value: rel.code });
    if (proj.platform) meta.push({ label: "Plataforma", value: proj.platform });
    if (typeof proj.alertLevel === "number" && proj.alertLevel > 0) {
      meta.push({ label: "Alerta", value: `Nivel ${proj.alertLevel}` });
    }
    if (proj.tags?.length) {
      meta.push({ label: "Etiquetas", value: proj.tags.join(", ") });
    }
    if (linkedNote?.tags?.length) {
      meta.push({ label: "Tags", value: linkedNote.tags.map((t) => `#${t}`).join(" ") });
    }
    const bodyPlainText = [proj.description || "", notePlain].filter(Boolean).join("\n");
    const previewHtml = linkedNote?.contentHtml || (proj.description ? `<p>${proj.description.replace(/</g, "&lt;")}</p>` : void 0);
    docs.push(
      makeDoc({
        id: `proj:${proj.id}`,
        source: "project",
        category: "planning",
        entityId: proj.id,
        linkedNoteId: linkedNote?.id,
        title: proj.name,
        code,
        subtitle: rel ? `Proyecto \xB7 ${rel.code}` : "Proyecto",
        color: proj.color,
        updatedAt: linkedNote?.updatedAt,
        bodyPlainText,
        previewHtml,
        metadataFields: meta
      })
    );
  });
  for (const item of items) {
    const linkedNote = resolveLinkedNoteForEntity(linkedMap, "task", item.id, item.linkedNoteId);
    if (linkedNote) consumedNoteIds.add(linkedNote.id);
    const notePlain = linkedNote ? extractPlainTextFromNoteHtml(linkedNote.contentHtml) : "";
    const ticket = extractTicketCode(item.name);
    const code = ticket || item.displayId || (item.taskIndex ? `T${item.taskIndex}` : void 0);
    const parentProj = item.projectId ? projectById.get(item.projectId) : void 0;
    const rel = item.releaseId ? releaseById.get(item.releaseId) : parentProj?.releaseId ? releaseById.get(parentProj.releaseId) : void 0;
    const meta = [];
    const itemTicketType = detectElementTicketType(item.name);
    if (itemTicketType) meta.push({ label: "Tipo Ticket", value: itemTicketType });
    if (parentProj) meta.push({ label: "Proyecto", value: parentProj.name });
    if (rel) meta.push({ label: "Release", value: rel.code });
    if (item.startDate || item.endDate) {
      meta.push({
        label: "Fechas",
        value: item.type === "milestone" ? item.startDate : `${item.startDate} \u2192 ${item.endDate}`
      });
    }
    if (item.assignee) meta.push({ label: "Equipo / Asignado", value: item.assignee });
    if (item.platform) meta.push({ label: "Plataforma", value: item.platform });
    if (item.tags?.length) meta.push({ label: "Etiquetas", value: item.tags.join(", ") });
    if (linkedNote?.tags?.length) {
      meta.push({ label: "Tags", value: linkedNote.tags.map((t) => `#${t}`).join(" ") });
    }
    const bodyPlainText = [item.notes || "", notePlain].filter(Boolean).join("\n");
    const previewHtml = linkedNote?.contentHtml || (item.notes ? `<p>${item.notes.replace(/</g, "&lt;")}</p>` : void 0);
    docs.push(
      makeDoc({
        id: `item:${item.id}`,
        source: item.type === "milestone" ? "milestone" : "task",
        category: "planning",
        entityId: item.id,
        linkedNoteId: linkedNote?.id,
        title: item.name,
        code,
        subtitle: parentProj ? `${item.type === "milestone" ? "Hito" : "Tarea"} \xB7 ${parentProj.name}` : item.type === "milestone" ? "Hito" : "Tarea",
        color: getItemEffectiveColor(item),
        updatedAt: linkedNote?.updatedAt,
        bodyPlainText,
        previewHtml,
        metadataFields: meta
      })
    );
  }
  for (const note of notes) {
    if (consumedNoteIds.has(note.id)) continue;
    const plain = extractPlainTextFromNoteHtml(note.contentHtml);
    const meta = [{ label: "Carpeta", value: note.folder }];
    if (note.tags.length > 0) {
      meta.push({ label: "Tags", value: note.tags.map((t) => `#${t}`).join(" ") });
    }
    docs.push(
      makeDoc({
        id: `note:${note.id}`,
        source: "note",
        category: "notes",
        entityId: note.id,
        linkedNoteId: note.id,
        title: note.title.trim() || "Nota sin t\xEDtulo",
        subtitle: `Nota \xB7 ${note.folder}`,
        updatedAt: note.updatedAt,
        bodyPlainText: plain,
        previewHtml: note.contentHtml,
        metadataFields: meta
      })
    );
  }
  const notesById = new Map(notes.map((n) => [n.id, n]));
  for (const entry of calendarEntries) {
    const calEntityType = entry.entityType === "milestone" ? "task" : entry.entityType;
    const calLinkedNote = notesById.get(entry.entityId) ?? resolveLinkedNoteForEntity(linkedMap, calEntityType, entry.entityId) ?? (entry.projectId ? resolveLinkedNoteForEntity(linkedMap, "project", entry.projectId) : void 0);
    const meta = [
      { label: "Fecha", value: entry.isoDate },
      { label: "Elemento", value: `${entry.entityCode} \xB7 ${entry.entityName}` },
      { label: "Origen", value: entry.source }
    ];
    if (entry.qgCode) meta.push({ label: "Quality Gate", value: `${entry.qgCode} ${entry.qgLabel || ""}`.trim() });
    if (entry.releaseCode) meta.push({ label: "Release", value: entry.releaseCode });
    if (entry.hashtags?.length) {
      meta.push({ label: "Tags", value: entry.hashtags.map((t) => `#${t}`).join(" ") });
    }
    docs.push(
      makeDoc({
        id: `cal:${entry.id}`,
        source: "calendar",
        category: "calendar",
        entityId: entry.entityId,
        linkedNoteId: calLinkedNote?.id,
        title: entry.qgCode ? `${entry.qgCode} \xB7 ${entry.entityName}` : `${entry.rawText} \xB7 ${entry.entityName}`,
        code: entry.isoDate,
        subtitle: `Calendario \xB7 ${entry.entityCode}`,
        color: entry.projectColor,
        bodyPlainText: entry.contextText,
        metadataFields: meta,
        calendarEntry: entry
      })
    );
  }
  return docs;
}
function buildSnippetAroundRange(text, range, contextChars = 48) {
  const cleanText = text.replace(/\s+/g, " ").trim();
  if (!cleanText) {
    return { snippetBefore: "", snippetMatch: "", snippetAfter: "" };
  }
  if (!range) {
    return {
      snippetBefore: cleanText.slice(0, 120) + (cleanText.length > 120 ? "\u2026" : ""),
      snippetMatch: "",
      snippetAfter: ""
    };
  }
  const start = Math.max(0, Math.min(range.start, text.length));
  const end = Math.max(start, Math.min(range.end, text.length));
  const leftStart = Math.max(0, start - contextChars);
  const rightEnd = Math.min(text.length, end + contextChars);
  const before = (leftStart > 0 ? "\u2026" : "") + text.slice(leftStart, start).replace(/\s+/g, " ");
  const match = text.slice(start, end).replace(/\s+/g, " ");
  const after = text.slice(end, rightEnd).replace(/\s+/g, " ") + (rightEnd < text.length ? "\u2026" : "");
  return { snippetBefore: before, snippetMatch: match, snippetAfter: after };
}
function executeUniversalSearch(index, rawQuery, category = "all") {
  const parsed = parseBooleanSearchQuery(rawQuery);
  const countsByCategory = {
    all: 0,
    planning: 0,
    notes: 0,
    calendar: 0
  };
  const matchedAll = [];
  for (const doc of index) {
    if (!parsed.ast) {
      countsByCategory.all += 1;
      countsByCategory[doc.category] += 1;
      const previewSource = doc.bodyPlainText || doc.subtitle || "";
      const snippet2 = buildSnippetAroundRange(previewSource, null);
      matchedAll.push({
        doc,
        matchCount: 0,
        firstMatch: null,
        matches: [],
        ...snippet2,
        score: doc.updatedAt ? Date.parse(doc.updatedAt) || 0 : 0
      });
      continue;
    }
    if (!evaluateAstOnText(parsed.ast, doc.normalizedSearchable)) {
      continue;
    }
    countsByCategory.all += 1;
    countsByCategory[doc.category] += 1;
    const matches = findTextMatchesForTerms(doc.searchableText, parsed.positiveTerms);
    const firstMatch = matches[0] ?? null;
    const bodyMatches = findTextMatchesForTerms(doc.bodyPlainText, parsed.positiveTerms);
    const titleMatches = findTextMatchesForTerms(
      `${doc.code ? `${doc.code} ` : ""}${doc.title}`,
      parsed.positiveTerms
    );
    let snippet;
    if (bodyMatches.length > 0) {
      snippet = buildSnippetAroundRange(doc.bodyPlainText, bodyMatches[0]);
    } else if (titleMatches.length > 0) {
      snippet = { snippetBefore: "", snippetMatch: "", snippetAfter: "" };
    } else {
      const metaText = doc.metadataFields.map((f) => `${f.label}: ${f.value}`).join(" \xB7 ");
      const metaMatches = findTextMatchesForTerms(metaText, parsed.positiveTerms);
      snippet = metaMatches.length > 0 ? buildSnippetAroundRange(metaText, metaMatches[0]) : { snippetBefore: "", snippetMatch: "", snippetAfter: "" };
    }
    let score = matches.length * 10;
    for (const t of parsed.positiveTerms) {
      if (doc.normalizedTitle === t.normalized) score += 200;
      else if (doc.normalizedTitle.startsWith(t.normalized)) score += 120;
      else if (doc.normalizedTitle.includes(t.normalized)) score += 60;
    }
    if (doc.source === "note" || doc.linkedNoteId) score += 5;
    matchedAll.push({
      doc,
      matchCount: matches.length,
      firstMatch,
      matches,
      ...snippet,
      score
    });
  }
  let filtered;
  if (category === "all") {
    filtered = matchedAll;
  } else if (typeof category === "string") {
    filtered = matchedAll.filter((r) => r.doc.category === category);
  } else {
    const allowedSet = category instanceof Set ? category : new Set(category);
    filtered = allowedSet.size === 0 ? [] : allowedSet.size >= ALL_UNIVERSAL_SEARCH_CATEGORIES.length ? matchedAll : matchedAll.filter((r) => allowedSet.has(r.doc.category));
  }
  if (parsed.ast) {
    filtered.sort((a, b) => b.score - a.score || a.doc.title.localeCompare(b.doc.title));
  }
  const totalOccurrences = filtered.reduce((sum, r) => sum + r.matchCount, 0);
  return {
    parsed,
    results: filtered,
    totalOccurrences,
    countsByCategory
  };
}
export {
  ALL_UNIVERSAL_SEARCH_CATEGORIES,
  buildUniversalSearchIndex,
  evaluateAstOnText,
  executeUniversalSearch,
  findTextMatchesForTerms,
  matchesBooleanSearchQuery,
  normalizeSearchText,
  normalizeWithIndexMap,
  parseBooleanSearchQuery,
  toggleUniversalSearchCategory
};
