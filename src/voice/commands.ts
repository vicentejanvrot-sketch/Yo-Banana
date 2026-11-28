/**
 * Turns what you said into an action, in English, French, Spanish or
 * Portuguese (Brazil). Pure functions, no React, so they are easy to test.
 *
 * Matching works on a normalised copy of the transcript (lower case, no
 * accents, punctuation → spaces) that keeps every character in place, so
 * positions found in it are also positions in what the recogniser returned.
 */
import type { Lang, Strings } from '../i18n';

/** What to do: show a screen, and/or change the wake phrase ("setWake"). */
export type Action = { screen?: string; doing: string; setWake?: string; id?: CommandId; url?: string; index?: number };

export type CommandId =
  | 'clear' | 'refreshFeeds' | 'feeds' | 'travel' | 'social' | 'video'
  | 'music' | 'mail' | 'messages' | 'ask' | 'apps' | 'settings' | 'photosApp' | 'photos' | 'openApp' | 'feedPlay' | 'feedNext' | 'feedPrev' | 'feedClose';

export type Aliases = Record<string, string[]>;

/** Lower case, accents removed, anything else than letters/digits/' becomes a space. Same length as the input. */
export function norm(s: string): string {
  let out = '';
  for (const ch of s.split('')) {
    let c = ch;
    try { c = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch {}
    c = c.toLowerCase();
    out += c.length === 1 && /[a-z0-9']/.test(c) ? c : ' ';
  }
  return out;
}

/** Normalised and with single spaces: how phrases are stored and compared. */
export const tidy = (s: string) => norm(s).replace(/\s+/g, ' ').trim();

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Regex source for a phrase, allowing any spacing between its words. */
const phraseSource = (p: string) => tidy(p).split(' ').filter(Boolean).map(escape).join('\\s+');

/** Ways speech engines tend to hear "Yo Banana" (in all four languages). */
const YO_BANANA = '(?:yo|you|yeah|yow|joe|jo|io|hey|oh|ho|ya|ia)\\s*bananas?';

function wakeRegex(wake: string, aliases: Aliases): RegExp {
  const parts = [phraseSource(wake), ...(aliases.wake ?? []).map(phraseSource)].filter(Boolean);
  if (tidy(wake) === 'yo banana') parts.push(YO_BANANA);
  return new RegExp(`\\b(?:${parts.join('|')})\\b`, 'g');
}

/**
 * Finds the last wake phrase in a transcript.
 * Returns where it ends (so the command after it can be read), or -1.
 */
export function findWake(text: string, wake: string, aliases: Aliases = {}): number {
  let end = -1;
  for (const m of norm(text).matchAll(wakeRegex(wake, aliases))) end = (m.index ?? 0) + m[0].length;
  return end;
}

type Rule = { id: CommandId; screen: string; doing: keyof Strings; words: Record<Lang, string> };

// Order matters: the first rule that matches wins. Words are regex sources on normalised text.
const RULES: Rule[] = [
  { id: 'settings', screen: 'settings', doing: 'doSettings', words: {
    en: 'settings|setup|set up|teach|train(?:ing)?',
    fr: 'reglages?|parametres?|configuration|apprendre|entrainement',
    es: 'ajustes|configuracion|configurar|ensenar|entrenar|entrenamiento',
    pt: 'ajustes|configuracoes|configurar|ensinar|treinar|treino',
  } },
  { id: 'feedClose', screen: '07-my-feeds', doing: 'doFeedClose', words: {
    en: 'close (?:it|this|that|the (?:video|post|player))|stop(?: it| this| the video| playing)?|back to (?:the )?(?:list|feeds?)',
    fr: 'ferme[rz]? ?(?:le|la)(?: video| post)?|arrete[rz]?|stop|retour a la liste',
    es: 'cierra(?:lo|la)|cierra (?:el video|la publicacion)|para(?:lo)?|detener|deten|volver a la lista',
    pt: 'fecha(?: isso| esse| o video| o post)|para[r]?|volta[r]? pra lista',
  } },
  { id: 'clear', screen: '01-home', doing: 'doClear', words: {
    en: 'hide|close|clear|home|go back|cancel|never ?mind',
    fr: 'cache[rz]?|masque[rz]?|ferme[rz]?|efface[rz]?|accueil|retour|annule[rz]?|laisse tomber',
    es: 'oculta[r]?|esconde[r]?|cierra|cerrar|limpia[r]?|inicio|volver|vuelve|cancela[r]?|olvidalo',
    pt: 'esconde[r]?|oculta[r]?|fecha[r]?|limpa[r]?|inicio|volta[r]?|cancela[r]?|deixa pra la',
  } },
  { id: 'refreshFeeds', screen: '07-my-feeds', doing: 'doRefreshFeeds', words: {
    en: 'refresh (?:all )?(?:my )?feeds?',
    fr: '(?:actualise[rz]?|rafraichi[rs]?|rafraichissez|mets? a jour) (?:tous )?(?:mes |les )?(?:flux|feeds?|actus?)',
    es: '(?:actualiza[r]?|refresca[r]?|recarga[r]?) (?:todos )?(?:mis |los )?(?:feeds?|noticias)',
    pt: '(?:atualiza[r]?|recarrega[r]?) (?:todos )?(?:os )?(?:meus )?(?:feeds?|noticias)',
  } },
  // My Feeds cards: "play the second one", "play it", "next", "previous".
  { id: 'feedPlay', screen: '07-my-feeds', doing: 'doFeedPlay', words: {
    en: '(?:play|open|watch|show me) (?:it|this|that|this one|that one|the (?:post|video))|(?:play|open|watch) (?:the |number |post |video |card )*(?:first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|one|two|three|four|five|[1-5])(?: one| post| video| card)?',
    fr: '(?:joue[rz]?|lance[rz]?|ouvre[rz]?|regarde[rz]?) (?:le|la|ca|celui ci|celle ci|ce post|cette video)|(?:joue[rz]?|lance[rz]?|ouvre[rz]?) (?:le |la |numero )*(?:premier|premiere|deuxieme|second|seconde|troisieme|quatrieme|cinquieme|un|une|deux|trois|quatre|cinq|[1-5])',
    es: '(?:reproduce|pon|abre|mira|ver) (?:lo|la|esto|este|esta|ese|esa|el video|la publicacion)|(?:reproduce|pon|abre) (?:el |la |numero )*(?:primero|primera|segundo|segunda|tercero|tercera|cuarto|cuarta|quinto|quinta|uno|una|dos|tres|cuatro|cinco|[1-5])',
    pt: '(?:toca|toque|abre|abra|assiste|ver|mostra) (?:isso|esse|essa|este|esta|o video|o post)|(?:toca|toque|abre|abra) (?:o |a |numero )*(?:primeiro|primeira|segundo|segunda|terceiro|terceira|quarto|quarta|quinto|quinta|um|uma|dois|duas|tres|quatro|cinco|[1-5])',
  } },
  { id: 'feedNext', screen: '07-my-feeds', doing: 'doFeedNext', words: {
    en: 'next (?:one|post|card|item|video)|next(?! song| track)|down',
    fr: '(?:post |video )?suivante?(?! chanson)|en dessous',
    es: '(?:la |el )?siguiente (?:publicacion|post|video)|siguiente(?! cancion)|abajo',
    pt: '(?:o )?proximo (?:post|video)|proximo|desce',
  } },
  { id: 'feedPrev', screen: '07-my-feeds', doing: 'doFeedPrev', words: {
    en: 'previous(?: one| post| card| video)?|go up|up one|back one',
    fr: 'precedente?|au dessus',
    es: 'anterior|arriba',
    pt: 'anterior|sobe',
  } },
  { id: 'feeds', screen: '07-my-feeds', doing: 'doFeeds', words: {
    en: 'my feeds?|feeds?|news',
    fr: 'my feeds?|feeds?|flux|actus?|actualites|nouvelles|infos?',
    es: 'my feeds?|feeds?|noticias|mis feeds?',
    pt: 'my feeds?|feeds?|noticias|meus feeds?',
  } },
  { id: 'travel', screen: '06-travel-one', doing: 'doTravel', words: {
    en: 'travel ?one|trip|trips|itinerary|flight|hotel',
    fr: 'travel ?one|voyages?|vols?|hotels?|itineraire|sejour',
    es: 'travel ?one|viajes?|vuelos?|hotel(?:es)?|itinerario',
    pt: 'travel ?one|viage[mn]s?|voos?|hote(?:l|is)|roteiro|itinerario',
  } },
  { id: 'photosApp', screen: 'photos-app', doing: 'doPhotosApp', words: {
    en: '(?:photos?|gallery|pictures?) app|app (?:for )?photos?|open (?:the )?photos app',
    fr: '(?:app|appli|application) (?:des )?photos?|ouvre[rz]? (?:l )?app(?:li)? photos?',
    es: '(?:app|aplicacion) (?:de )?fotos|(?:la )?app fotos',
    pt: '(?:app|aplicativo) (?:de |das )?fotos|o app fotos',
  } },
  { id: 'photos', screen: '11-photos', doing: 'doPhotos', words: {
    en: 'photos?|pictures?|pics|gallery|camera roll|my videos',
    fr: 'photos?|images|galerie|pellicule|mes videos',
    es: 'fotos?|imagenes|galeria|carrete|mis videos',
    pt: 'fotos?|imagens|galeria|rolo da camera|meus videos',
  } },
  { id: 'social', screen: '10-social-warning', doing: 'doSocial', words: {
    en: 'instagram|facebook|tik ?tok|linkedin|twitter|threads',
    fr: 'instagram|facebook|tik ?tok|linkedin|twitter|threads',
    es: 'instagram|facebook|tik ?tok|linkedin|twitter|threads',
    pt: 'instagram|facebook|tik ?tok|linkedin|twitter|threads',
  } },
  { id: 'video', screen: '05-youtube-corner', doing: 'doVideo', words: {
    en: 'youtube|video|videos|watch',
    fr: 'youtube|videos?|regarde[rz]?',
    es: 'youtube|videos?|mira[r]?|ver',
    pt: 'youtube|videos?|assisti[r]?|ver',
  } },
  { id: 'music', screen: '04-music', doing: 'doMusic', words: {
    en: 'music|spotify|playlist|song|songs|play|pause|skip|next song',
    fr: 'musique|spotify|playlist|chansons?|joue[rz]?|mets de la musique|pause|suivante?',
    es: 'musica|spotify|playlist|lista|cancion(?:es)?|reproduce|pon|pausa|siguiente',
    pt: 'musicas?|spotify|playlist|cancao|toca[r]?|pausa|proxima|pula[r]?',
  } },
  { id: 'mail', screen: '08-mail-browser', doing: 'doMail', words: {
    en: 'mail|email|e mail|gmail|inbox|browser|web|website|google|search',
    fr: 'mails?|e ?mails?|courriels?|gmail|boite|navigateur|web|site|google|recherche[rz]?|cherche[rz]?',
    es: 'correos?|e ?mails?|mails?|gmail|bandeja|navegador|web|pagina|google|busca[r]?',
    pt: 'e ?mails?|correio|gmail|caixa|navegador|site|web|google|pesquisa[r]?|busca[r]?',
  } },
  { id: 'messages', screen: '03-notifications', doing: 'doMessages', words: {
    en: 'message|messages|whatsapp|text|texts|call|calls|notifications?',
    fr: 'messages?|whatsapp|sms|textos?|appels?|notifications?',
    es: 'mensajes?|whatsapp|sms|llamadas?|notificaciones|notificacion',
    pt: 'mensage(?:m|ns)|whatsapp|sms|ligac(?:ao|oes)|chamadas?|notificac(?:ao|oes)',
  } },
  { id: 'ask', screen: '09-ask-ai', doing: 'doAsk', words: {
    en: 'ask|question|what|who|why|how|when|where|tell me',
    fr: 'demande[rz]?|question|qu est ce|quoi|qui|pourquoi|comment|quand|ou est|dis moi',
    es: 'pregunta[r]?|que es|quien|por que|como|cuando|donde|dime',
    pt: 'pergunta[r]?|o que|quem|por que|como|quando|onde|me diga|me fala',
  } },
  { id: 'apps', screen: '02-yo-banana-apps', doing: 'doApps', words: {
    en: 'apps|app|menu|open',
    fr: 'applis?|applications?|menu|ouvre[rz]?',
    es: 'apps?|aplicaciones|menu|abre|abrir',
    pt: 'apps?|aplicativos?|menu|abre|abrir',
  } },
];

const ruleRe = (src: string) => new RegExp(`\\b(?:${src})\\b`);

/** Which command the words match by the built-in keywords alone (current language, then English). */
export function matchBuiltIn(raw: string, lang: Lang): CommandId | null {
  const said = ` ${tidy(raw)} `;
  if (!said.trim()) return null;
  for (const l of lang === 'en' ? ['en'] as Lang[] : [lang, 'en'] as Lang[]) {
    for (const r of RULES) if (ruleRe(r.words[l]).test(said)) return r.id;
  }
  return null;
}

/** Which command a trained phrase points to (longest match wins). */
/** Words that appear in many commands, in all four languages: they say nothing about which command was meant. */
const FILLER = new Set(
  ('open show play put start go to the a an my me please now app ' +
   'ouvre ouvrir montre affiche joue mets lance le la les l un une mes mon ma moi stp ' +
   'abre abrir muestra pon reproduce el los las un una mis mi me por favor ' +
   'mostra toca coloca o os as um uma meus minhas meu minha pra para')
    .split(' '),
);

/** A trained phrase without filler words; empty if nothing specific is left. */
export function aliasCore(p: string): string {
  return tidy(p).split(' ').filter(w => w && !FILLER.has(w)).join(' ');
}

function matchAlias(raw: string, aliases: Aliases): CommandId | null {
  const said = ` ${tidy(raw)} `;
  let best: { id: CommandId; len: number } | null = null;
  for (const [id, list] of Object.entries(aliases)) {
    if (id === 'wake') continue;
    for (const p of list) {
      // Match on the specific words only: a phrase like "open" (training heard just that
      // for "open mail") must not catch "open trouble one".
      const core = aliasCore(p);
      if (core && said.includes(` ${core} `) && (!best || core.length > best.len)) best = { id: id as CommandId, len: core.length };
    }
  }
  return best?.id ?? null;
}

// "change my wake word to Hey Nova" / "reset my wake word", per language. Group 1 = the new phrase.
const WAKE_WORDS: Record<Lang, string> = {
  en: "wake\\s*(?:up\\s*)?(?:word|phrase|sentence|name)",
  fr: "(?:phrase|mot)\\s+d\\s*'?\\s*(?:activation|eveil|reveil)",
  es: "(?:frase|palabra)\\s+de\\s+(?:activacion|despertar)",
  pt: "(?:frase|palavra)\\s+de\\s+(?:ativacao|despertar)",
};
const SET_VERB: Record<Lang, [string, string]> = {
  en: ['(?:change|set|make)\\s+(?:my\\s+|the\\s+)?', '\\s+(?:to|into|as)\\s+'],
  fr: ['(?:change[rz]?|mets|mettre|definis|definir)\\s+(?:ma\\s+|la\\s+|mon\\s+|le\\s+)?', '\\s+(?:en|a|par|pour)\\s+'],
  es: ['(?:cambia[r]?|pon|define|definir)\\s+(?:mi\\s+|la\\s+)?', '\\s+(?:a|por|en)\\s+'],
  pt: ['(?:muda[r]?|troca[r]?|altera[r]?|define|definir)\\s+(?:a\\s+|minha\\s+)?', '\\s+(?:para|pra|por)\\s+'],
};
const RESET_VERB: Record<Lang, string> = {
  en: 'reset\\s+(?:my\\s+|the\\s+)?',
  fr: '(?:reinitialise[rz]?|remets?)\\s+(?:ma\\s+|la\\s+|mon\\s+|le\\s+)?',
  es: '(?:restablece[r]?|reinicia[r]?|resetea[r]?)\\s+(?:mi\\s+|la\\s+)?',
  pt: '(?:redefin[ea]|redefinir|reseta[r]?|reinicia[r]?)\\s+(?:a\\s+|minha\\s+)?',
};

/** Capitalises each word of a phrase and drops punctuation: "hey  nova!" → "Hey Nova". */
export function tidyPhrase(p: string) {
  return p.replace(/[^a-zA-Z0-9À-ɏ' ]+/g, ' ').replace(/\s+/g, ' ').trim()
    .split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}

/** "Change my wake word to …" / "reset my wake word", in the current language or English. */
function wakeCommand(raw: string, lang: Lang, t: Strings): Action | null {
  const n = norm(raw);
  for (const l of lang === 'en' ? ['en'] as Lang[] : [lang, 'en'] as Lang[]) {
    if (new RegExp(`\\b${RESET_VERB[l]}${WAKE_WORDS[l]}\\b`).test(n)) return { setWake: 'Yo Banana', doing: t.wakeReset };
    const m = new RegExp(`\\b${SET_VERB[l][0]}${WAKE_WORDS[l]}${SET_VERB[l][1]}`).exec(n);
    if (m) {
      // norm() keeps positions, so the phrase can be cut from the original (keeps accents and case).
      const phrase = tidyPhrase(raw.slice(m.index + m[0].length));
      if (phrase.split(' ').filter(Boolean).length >= 2) return { setWake: phrase, doing: t.wakeSet(phrase) };
      return { doing: t.wakeTooShort };
    }
  }
  return null;
}

/**
 * Phone apps Yo Banana can open full screen: "open Spotify", "abre o WhatsApp".
 * Social apps (Instagram, TikTok…) are left out on purpose: they get the
 * "this fills your view" warning first. Travel One and My Feeds open as panels.
 */
const PHONE_APPS: { name: string; words: string; url: string }[] = [
  { name: 'Spotify', words: 'spotify|spot if i|spotty fly', url: 'spotify:' },
  { name: 'YouTube', words: 'youtube|you tube', url: 'youtube://' },
  { name: 'Netflix', words: 'netflix', url: 'nflx://' },
  { name: 'WhatsApp', words: 'whatsapp|whats app', url: 'whatsapp://' },
  { name: 'Gmail', words: 'gmail|g mail', url: 'googlegmail://' },
  { name: 'Google Maps', words: 'google maps', url: 'comgooglemaps://' },
  { name: 'Maps', words: 'maps|apple maps|mapas|plans|cartes', url: 'maps://' },
  { name: 'Waze', words: 'waze|ways', url: 'waze://' },
  { name: 'Apple Music', words: 'apple music|music app|musica|musique', url: 'music://' },
  { name: 'Uber', words: 'uber', url: 'uber://' },
  { name: 'Calendar', words: 'calendar|calendario|calendrier|agenda', url: 'calshow:' },
  { name: 'Messages', words: 'messages app|imessage', url: 'sms:' },
];
const OPEN_VERB: Record<Lang, string> = {
  en: '(?:open|launch|start|go to|show me|bring up)',
  fr: '(?:ouvre[rz]?|lance[rz]?|demarre[rz]?|va sur)',
  es: '(?:abre|abrir|abra|lanza[r]?|inicia[r]?|ve a)',
  pt: '(?:abre|abrir|abra|abri|inicia[r]?|vai pro|vai para)',
};

function openAppCommand(raw: string, lang: Lang, t: Strings): Action | null {
  const said = ` ${tidy(raw)} `;
  for (const l of lang === 'en' ? ['en'] as Lang[] : [lang, 'en'] as Lang[]) {
    for (const app of PHONE_APPS) {
      // "open Spotify", "open the Spotify app", or just "Spotify app".
      const re = new RegExp(`\\b(?:${OPEN_VERB[l]}\\s+(?:(?:the|o|a|el|la|l|le)\\s+)?(?:${app.words})|(?:${app.words})\\s+app)\\b`);
      if (re.test(said)) return { id: 'openApp', url: app.url, doing: t.doOpenApp(app.name) };
    }
  }
  return null;
}

const ORDINALS: [RegExp, number][] = [
  // "one" alone is skipped ("play the second one", "this one"); "number one" / "play one" still count.
  [/\b(?:first|1st|1|premier|premiere|primero|primera|primeiro|primeira|(?:number|numero|play|open|toca|abre|joue|ouvre|reproduce|pon) (?:one|un|une|uno|una|um|uma))\b/, 0],
  [/\b(?:second|2nd|two|2|deuxieme|seconde?|deux|segundo|segunda|dos|dois|duas)\b/, 1],
  [/\b(?:third|3rd|three|3|troisieme|trois|tercero|tercera|tres)\b/, 2],
  [/\b(?:fourth|4th|four|4|quatrieme|quatre|cuarto|cuarta|cuatro|quarto|quarta|quatro)\b/, 3],
  [/\b(?:fifth|5th|five|5|cinquieme|cinq|quinto|quinta|cinco)\b/, 4],
];
/** "play the second one" → 1. Undefined when no number was said ("play it"). */
function ordinalIn(raw: string): number | undefined {
  const said = ` ${tidy(raw)} `;
  for (const [re, i] of ORDINALS) if (re.test(said)) return i;
  return undefined;
}

/** Maps a command (the words after the wake phrase) to an action, or null if not understood. */
export function parseCommand(raw: string, lang: Lang, t: Strings, aliases: Aliases = {}): Action | null {
  const wake = wakeCommand(raw, lang, t);
  if (wake) return wake;
  const app = openAppCommand(raw, lang, t);
  if (app) return app;
  // A clear built-in command wins; then what training learned; the generic "open/apps" comes last.
  const builtIn = matchBuiltIn(raw, lang);
  const id = (builtIn && builtIn !== 'apps' ? builtIn : null) ?? matchAlias(raw, aliases) ?? builtIn;
  const r = id && RULES.find(x => x.id === id);
  if (!r) return null;
  const action: Action = { id: r.id, screen: r.screen, doing: t[r.doing] as string };
  if (r.id === 'feedPlay') action.index = ordinalIn(raw);
  return action;
}

/** Words that help the speech engine hear our app names and commands correctly. */
export function contextWords(wake: string, lang: Lang): string[] {
  const brands = ['Travel One', 'My Feeds', 'YouTube', 'Spotify', 'Instagram', 'TikTok', 'LinkedIn', 'WhatsApp', 'Gmail', 'Netflix', 'Waze', 'Google Maps'];
  return [wake, 'Yo Banana', ...brands, ...TRAINING[lang].map(s => s.say)];
}

/** Phrases the "Teach Yo Banana" setup asks you to say (without the wake phrase). */
export const TRAINING: Record<Lang, { id: CommandId; say: string }[]> = {
  en: [
    { id: 'travel', say: 'open Travel One' },
    { id: 'feeds', say: 'my feeds' },
    { id: 'music', say: 'play music' },
    { id: 'video', say: 'YouTube' },
    { id: 'messages', say: 'show messages' },
    { id: 'mail', say: 'open mail' },
    { id: 'ask', say: 'ask AI' },
    { id: 'clear', say: 'hide' },
  ],
  fr: [
    { id: 'travel', say: 'ouvre Travel One' },
    { id: 'feeds', say: 'mes actus' },
    { id: 'music', say: 'joue de la musique' },
    { id: 'video', say: 'YouTube' },
    { id: 'messages', say: 'montre les messages' },
    { id: 'mail', say: 'ouvre les mails' },
    { id: 'ask', say: 'question pour l’IA' },
    { id: 'clear', say: 'cacher' },
  ],
  es: [
    { id: 'travel', say: 'abre Travel One' },
    { id: 'feeds', say: 'mis noticias' },
    { id: 'music', say: 'pon música' },
    { id: 'video', say: 'YouTube' },
    { id: 'messages', say: 'muestra los mensajes' },
    { id: 'mail', say: 'abre el correo' },
    { id: 'ask', say: 'pregunta a la IA' },
    { id: 'clear', say: 'ocultar' },
  ],
  pt: [
    { id: 'travel', say: 'abre o Travel One' },
    { id: 'feeds', say: 'minhas notícias' },
    { id: 'music', say: 'toca música' },
    { id: 'video', say: 'YouTube' },
    { id: 'messages', say: 'mostra as mensagens' },
    { id: 'mail', say: 'abre o e-mail' },
    { id: 'ask', say: 'pergunta pra IA' },
    { id: 'clear', say: 'esconder' },
  ],
};
