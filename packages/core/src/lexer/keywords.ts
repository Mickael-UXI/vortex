import type { KeywordType } from "./tokens.js";

/**
 * Every accepted spelling of every keyword. Accent tolerance is explicit: only the spellings
 * listed here are keywords (no generic diacritic stripping, which would turn the identifier
 * `sé` into `se`). `mostrar`/`print` are deliberately absent: they are native functions.
 */
export const KEYWORD_TABLE: Readonly<Record<KeywordType, readonly string[]>> = {
  VAR: ["variável", "variavel", "var", "let"],
  CONST: ["constante", "const"],
  FUNCTION: ["função", "funcao", "fn", "function"],
  RETURN: ["retornar", "return"],
  IF: ["se", "if"],
  ELSE: ["senão", "senao", "else"],
  WHILE: ["enquanto", "while"],
  FOR: ["para", "for"],
  IN: ["em", "in"],
  BREAK: ["parar", "break"],
  CONTINUE: ["continuar", "continue"],
  AND: ["e", "and"],
  OR: ["ou", "or"],
  NOT: ["não", "nao", "not"],
  TRUE: ["verdadeiro", "true"],
  FALSE: ["falso", "false"],
  NULL: ["nulo", "null"],
  IMPORT: ["importar", "import"],
  EXPORT: ["exportar", "export"],
  FROM: ["de", "from"],
  AS: ["como", "as"],
};

function buildKeywords(): ReadonlyMap<string, KeywordType> {
  const map = new Map<string, KeywordType>();
  for (const [type, spellings] of Object.entries(KEYWORD_TABLE) as [
    KeywordType,
    readonly string[],
  ][]) {
    for (const spelling of spellings) {
      map.set(spelling.normalize("NFC"), type);
    }
  }
  return map;
}

/** Spelling (NFC) → canonical token type. The single source of truth used by the lexer. */
export const KEYWORDS: ReadonlyMap<string, KeywordType> = buildKeywords();
