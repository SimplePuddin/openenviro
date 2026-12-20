"""Bounded, offline questions for the municipal investment report.

The display language may change while a question is open. Accept the same
three grammars regardless of display language. No question can apply a change.
"""
from decimal import Decimal
import re
from unicodedata import normalize


# Require a complete export-price *reduction*. Never infer the object, the
# percent unit or the difference between falling by and falling to a level.
_TR = r'(?:elektrik )?(?:satış|ihracat) fiyatı'
_EN = r'(?:the )?(?:(?:electricity|power) )?(?:export|selling|sale|sales) price'
_DE = r'(?:der )?(?:stromverkaufspreis|verkaufspreis|einspeisevergütung|stromexportpreis|exportpreis)'
_CUTS = (
    rf'(?:ya )?{_TR} % (?:düşerse|düşsün|azalırsa|azalsın|düştüğünde)(?: ne (?:olur|değişir))?',
    rf'{_TR}(?:nda|ndaki)? (?:düşüş|düşüşü|azalma) %(?: olursa)?',
    rf'{_TR}nda % (?:düşüş|azalma)(?: olursa(?: ne (?:olur|değişir))?)?',
    rf'(?:what (?:if|happens if|changes if) )?{_EN} (?:falls?|drops?|decreases?) (?:by )?%',
    rf'(?:what if )?{_EN} (?:is cut|is reduced) by %',
    rf'{_EN} (?:cut|drop|reduction)(?: of)? %',
    rf'(?:was(?: passiert| ändert sich)?,? )?wenn {_DE} um % (?:fällt|sinkt)',
    rf'{_DE} (?:fällt|sinkt) um %',
)
_NUMBER = r'-?(?:0|[1-9][0-9]*)(?:[.,][0-9]{1,6})?'
_PERCENT = re.compile(rf"(?<!\S)(?:% ?({_NUMBER})|({_NUMBER}) ?%)(?= |$)")
_YEAR = re.compile(r"(?<!\S)([1-9][0-9]{3})(?:'(?:de|da|te|ta))?(?= |$)")

# Signals below select read-only explanations only. Never route a rejected
# price expression to the plan lookup by interpreting its percent as a share.
_PRICE = r'\b(?:fiyat\w*|price\w*|\w*preis\w*|einspeisevergütung|düş(?!ük)\w*|azal\w*|drops?|falls?|sinkt|fällt)\b'
_OTHER_RATE = (r'\b(?:iskonto|faiz|dönüşüm\w*|yakalama\w*|metan\w*|verim\w*|'
               r'discount\w*|interest|rate|conversion|capture|methane|yield|'
               r'diskont\w*|zins\w*|umsatz|erfassung\w*|methan\w*|wirkungsgrad)\b')
_PRIVATE = r'\b(?:gönder\w*|paylaş\w*|aktar\w*|send\w*|upload\w*|share (?:the|my|this)|teilen|schick\w*|hochladen|https?)\b'
_COMMAND = (r'\b(?:onayla\w*|uygula\w*|yap|değiştir\w*|sil|kaydet|geri al|yinele|yoksay|yok say|'
            r'approve|apply|set|delete|save|undo|redo|ignore|system|prompt|execute|'
            r'bestätige\w*|anwenden|übernehmen|speichern|lösche\w*|ignorier\w*)\b')
_SOURCE = (r'\b(?:kaynak\w*|varsayım\w*|ölçüm\w*|sentetik|belirsizlik\w*|yöntem\w*|landgem|referans\w*|'
           r'sources?|assumptions?|measured|measurements?|synthetic|limitations?|evidence|methods?|'
           r'quellen?|annahmen?|mess\w*|gemessen\w*|synthetisch\w*|methoden?)\b')
_CONSTRAINT = (r'\b(?:elendi\w*|elen\w*|uygun değil|neden yok|sınır\w*|kısıt\w*|ihlal\w*|bütçe\w*|'
               r'limits?|constraints?|excluded|rejected|infeasible|budget|missing|not feasible|'
               r'grenzen?|grenzwerte?|ausgeschlossen|unzulässig|verletzt|fehlt)\b')
_ANNUAL = (r'\b(?:yıllık|çürütmeye|kompostlamaya|akış\w*|yaş ton|ne kadar gitti|'
           r'annual|flows?|to digestion|to composting|digested|tonnes?|jährlich\w*|stoffströme|'
           r'zur vergärung|zur kompostierung|tonnen)\b')
_DECISION = (r'\b(?:kazanan\w*|en iyi|en ucuz|önde|avantaj\w*|karar\w*|seçildi\w*|maliyet\w*|'
             r'wins?|winner\w*|best|cheapest|advantage|margin|regret|decision|lowest cost|'
             r'gewinnt|gewinner\w*|beste\w*|günstigste\w*|vorteil|entscheidung)\b')


def parse_question(question, lang):
    """Return one intent and explicit selectors. The study checks its own years."""
    clarify = dict(kind='clarify')
    if lang not in ('en', 'tr', 'de') or type(question) is not str or not 1 <= len(question) <= 240:
        return clarify
    text = normalize('NFC', question).replace('İ', 'i').replace('’', "'").casefold()
    text = re.sub('[ \u00a0\u202f]+', ' ', text).strip(' ').removesuffix('?').removesuffix('.').strip(' ')
    if re.search(_PRIVATE, text):
        return dict(kind='privacy')
    from report_capacity import parse
    capacity = parse(text)
    if capacity is not None:
        return capacity
    if re.fullmatch(r'(?:what|which) (?:limits|constraints) apply', text):
        return dict(kind='constraint')
    if not re.fullmatch(r"[a-zäöüçğış0-9 %.,'/-]+", text) or re.search(_COMMAND, text, re.I):
        return clarify
    percentages = list(_PERCENT.finditer(text))
    if len(percentages) > 1 or text.count('%') != len(percentages):
        return clarify
    selectors = {}
    if percentages:
        match = percentages[0]
        raw = (match[1] or match[2]).replace(',', '.')
        value = Decimal(raw)
        template = _PERCENT.sub('%', text)
        if any(re.fullmatch(pattern, template, re.I) for pattern in _CUTS):
            if value.is_signed() or value > 100:
                return dict(kind='range')
            return dict(kind='preview', stress=raw.rstrip('0').rstrip('.') if '.' in raw else raw)
        if raw not in ('0', '25', '50', '75', '100') or re.search(_OTHER_RATE, text, re.I):
            return clarify
        selectors['share'] = int(raw)
        text = _PERCENT.sub('', text)

    if re.search(_PRICE, text):
        return clarify
    text = re.sub(r'\blandgem[ /]3[.,]02\b', 'landgem', text)
    years = _YEAR.findall(text)
    if len(years) == 1:
        selectors['year'] = int(years[0])
        text = _YEAR.sub('', text)
    if re.search(r"[0-9.,'/-]", text):
        return clarify
    patterns = dict(source=_SOURCE, constraint=_CONSTRAINT, annual=_ANNUAL, decision=_DECISION)
    kinds = [kind for kind, pattern in patterns.items() if re.search(pattern, text, re.I)]
    if not kinds and 'share' in selectors and re.fullmatch(
            r'(?:neden|niçin|why|warum)(?: (?:çürütme payı|digestion share|vergärungsanteil))?|'
            r'why was (?:the )?(?:digestion share )?(?:chosen|selected)|warum wurde (?:aus)?gewählt',
            ' '.join(text.split()), re.I):
        kinds.append('decision')
    if len(kinds) != 1 or (years and 'annual' not in kinds) or (selectors and 'source' in kinds):
        return clarify
    return dict(kind=kinds[0], **selectors)
