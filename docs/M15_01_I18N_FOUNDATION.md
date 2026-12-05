# M15.01 — Internationalization foundation

This additive change introduces a presentation-only localization layer. It does not change any engineering formula, unit conversion, persisted city scenario, export schema, or Academy record. Existing screens remain English in this stage; the language selector, React integration and preference persistence belong to M15.02 and later stages.

## API

```ts
import { createTranslator, resolveLanguage, getLanguageMetadata } from './i18n.ts';

const t = createTranslator('tr-TR');
t('nav.landfill.name'); // Düzenli Depolama Tasarımı
t('common.loadSakarya', { year: 2060 }); // Sakarya 2060 senaryosunu yükle
resolveLanguage('de-DE'); // en (until German is implemented)
getLanguageMetadata('tr').locale; // tr-TR
```

`MessageKey` is derived from the English catalog. The Turkish catalog must contain exactly those keys at compile time. Named placeholders must match across catalogs; tests enforce that contract. Unknown keys, missing/extra parameters, and nonfinite numeric parameters fail explicitly. Unknown or malformed language tags resolve to English. Messages are immutable and translators do not share mutable state. Interpolated values are plain text; render through React text nodes, not `dangerouslySetInnerHTML`. Do not translate stable IDs, formula variables, export schemas, saved names, or calculation values. Locale-specific numeric/date formatting and plural rules will be addressed later; named parameter interpolation currently uses `String(value)` and does not localize numbers.

## Verification

From the repository root, with the existing Node environment:

```cmd
node --test "packages/core/tests/*.test.ts"
npm --prefix apps/web run build && npm --prefix apps/web run lint
```

No new dependencies or existing file replacements. The foundation is not yet mounted in the application. A future React provider will hold the active language and a separate storage key, leaving the engineering providers mounted.
