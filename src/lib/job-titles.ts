// (Xperia fork) Whether two job titles are about the same kind of work, by
// their words, in English and Spanish: a first guess at which roles count as
// experience for a profile's jobs, until the user says.

/** Says nothing of the work: small words and levels. */
const FILLER = new Set(
  "a al and as at by da de del do e el en for in la las los m f w h x d o of or para por the to y with con junior jr senior sr mid middle lead head chief staff principal trainee intern becario becaria practicas associate asociado i ii iii".split(" "),
);
/** Kinds of job found in every field: they only tell when a title says nothing else. */
const KINDS = new Set("engineer manager specialist consultant analyst assistant technician officer director coordinator expert architect designer teacher professional responsable jefe jefa".split(" "));

/** Spellings, in either language, that count as the same word. */
const SAME: Record<string, readonly string[]> = {
  ai: ["ia", "inteligencia", "intelligence", "artificial", "ml", "llm", "machine", "learning"],
  data: ["datos", "dato"],
  developer: ["development", "programmer", "programador", "programadora", "desarrollador", "desarrolladora", "desarrollo", "software", "backend", "frontend", "fullstack", "web"],
  engineer: ["engineering", "ingeniero", "ingeniera", "ingenieria"],
  analyst: ["analista"],
  consultant: ["consultor", "consultora"],
  technician: ["tecnico", "tecnica"],
  designer: ["disenador", "disenadora"],
  architect: ["arquitecto", "arquitecta"],
  specialist: ["especialista"],
  manager: ["gestor", "gestora"],
  coordinator: ["coordinador", "coordinadora"],
  teacher: ["profesor", "profesora"],
  assistant: ["ayudante", "asistente"],
};
const CANONICAL = new Map(Object.entries(SAME).flatMap(([word, spellings]) => spellings.map((spelling) => [spelling, word] as const)));

/** The words of a title that say what it's about; its kind of job only when that's all it says. */
function telling(title: string): string[] {
  const words = title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\b(back|front|full)[\s-]+(end|stack)\b/g, "$1$2")
    .split(/[^\p{L}\p{N}+#]+/u)
    .filter((word) => word !== "" && !FILLER.has(word))
    .map((word) => CANONICAL.get(word) ?? word);
  const own = words.filter((word) => !KINDS.has(word));
  return own.length > 0 ? own : words;
}

/** "Desarrollador de IA" and "AI Engineer" are alike; "Sales Engineer" and "AI Engineer" aren't. */
export function similarTitles(a: string, b: string): boolean {
  const words = new Set(telling(a));
  return telling(b).some((word) => words.has(word));
}
