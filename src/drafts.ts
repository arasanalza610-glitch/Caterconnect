// What a person has typed but not yet sent, kept on the phone itself.
//
// He writes a long message or a long work description, goes back to Home to check
// something, and comes back: the words must still be there. A draft is kept per
// account, per role and per screen, so one role's draft never turns up in another's,
// and it survives a reload because it lives in the phone's storage, not in memory.
const STORE = "hh_drafts";

type Book = Record<string, string>;

function read(): Book {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Book) : {};
  } catch {
    return {};
  }
}

function write(book: Book) {
  try {
    localStorage.setItem(STORE, JSON.stringify(book));
  } catch {
    // a full or blocked storage just means no draft, never a broken screen
  }
}

// A draft belongs to one screen: the same text box on two screens is two drafts.
export function draftKey(parts: (string | number | null | undefined)[]) {
  return parts.filter((p) => p !== null && p !== undefined && p !== "").join("|");
}

export function getText(key: string): string {
  return read()[key] ?? "";
}

export function setText(key: string, value: string) {
  const book = read();
  if (value.trim()) book[key] = value;
  else delete book[key];
  write(book);
}

export function clearText(key: string) {
  const book = read();
  delete book[key];
  write(book);
}

export function getForm<T extends Record<string, unknown>>(key: string): Partial<T> {
  const raw = read()[key];
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Partial<T>) : {};
  } catch {
    return {};
  }
}

export function setForm(key: string, value: Record<string, unknown>) {
  const book = read();
  const empty = Object.values(value).every((v) => v === "" || v === null || v === undefined);
  if (empty) delete book[key];
  else book[key] = JSON.stringify(value);
  write(book);
}

export function clearForm(key: string) {
  const book = read();
  delete book[key];
  write(book);
}
