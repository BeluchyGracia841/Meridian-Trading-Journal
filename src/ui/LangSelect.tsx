import { LANGS, loadLang, type Lang } from '../lib/i18n'

/** The words are fetched first, so the page changes in one go. If they cannot be, the language stays. */
export function LangSelect({ value, onChange, label, short }: { value: Lang; onChange: (l: Lang) => void; label: string; short?: boolean }) {
  const pick = (l: Lang) => { loadLang(l).then(() => onChange(l)).catch(e => console.error(e)) }
  return <select className={short ? 'lang short' : 'lang'} aria-label={label} title={label} value={value} onChange={e => pick(e.target.value as Lang)}>{LANGS.map(([l, name]) => <option key={l} value={l} lang={l}>{short ? l.toUpperCase() : name}</option>)}</select>
}
