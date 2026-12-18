import { Platform } from 'react-native';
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
export type Action = { screen?: string; doing: string; setWake?: string; id?: CommandId; url?: string; index?: number; question?: string; comms?: Comms; pip?: string; query?: string; corner?: Corner; spot?: Spot; nudge?: 'up' | 'down' | 'left' | 'right'; pane?: Pane; side?: 'left' | 'right' };

/** What a half of the split screen can show. */
export type Pane = 'youtube' | 'feeds' | 'ask' | 'travel' | 'photos' | 'mail' | 'camera';

/** Where "move window to …" puts the window. */
export type Spot = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center' | 'left' | 'right' | 'top' | 'bottom';

export function nudgeIn(raw: string): 'up' | 'down' | 'left' | 'right' {
  const s = ` ${tidy(raw)} `;
  if (/\b(?:left|gauche|izquierda|esquerda)\b/.test(s)) return 'left';
  if (/\b(?:right|droite|derecha|direita)\b/.test(s)) return 'right';
  if (/\b(?:down|lower|bas|descend\w*|abajo|baja\w*|baixo|desce\w*)\b/.test(s)) return 'down';
  return 'up';
}

export function spotIn(raw: string): Spot {
  const s = ` ${tidy(raw)} `;
  const left = /\b(?:left|gauche|izquierda|esquerda)\b/.test(s);
  const right = /\b(?:right|droite|derecha|direita)\b/.test(s);
  const top = /\b(?:top|up|upper|haut|arriba|superior|cima|alto)\b/.test(s);
  const bottom = /\b(?:bottom|down|lower|bas|abajo|inferior|baixo)\b/.test(s);
  const v = top ? 'top' : bottom ? 'bottom' : '';
  const h = left ? 'left' : right ? 'right' : '';
  return ((v && h) ? `${v}-${h}` : v || h || 'center') as Spot;
}

/** Where "side view" puts the shrunken HUD. */
export type Corner = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

/** "side view left", "vista lateral arriba a la derecha": which corner was said (bottom right if none). */
export function cornerIn(raw: string): Corner {
  const s = ` ${tidy(raw)} `;
  const left = /\b(?:left|gauche|izquierda|esquerda)\b/.test(s);
  const top = /\b(?:top|up|upper|haut|arriba|superior|cima|alto)\b/.test(s);
  return `${top ? 'top' : 'bottom'}-${left ? 'left' : 'right'}` as Corner;
}

/** What is on screen right now, so short words like "pause" or "next" go to the right place. */
export type Context = { youtube?: boolean; recording?: boolean; music?: boolean };

/** How to reach someone: a phone call, FaceTime, Apple Messages (SMS/iMessage) or WhatsApp. */
export type Via = 'phone' | 'facetime' | 'sms' | 'whatsapp';
/**
 * "call Mom", "text Paul saying I'm late", "WhatsApp Ana I'm here".
 * who = the name or number as said; body = the message, when it was clearly
 * separated ("saying …"). Without a separator, body is undefined and the
 * contact lookup works out where the name ends ("text Mom I'm on my way").
 */
export type Comms = { kind: 'call' | 'text'; via: Via; who: string; body?: string };

export type CommandId =
  | 'clear' | 'refreshFeeds' | 'feeds' | 'travel' | 'social' | 'video'
  | 'music' | 'mail' | 'messages' | 'ask' | 'apps' | 'settings' | 'photosApp' | 'photos' | 'openApp' | 'feedPlay' | 'feedNext' | 'feedPrev' | 'feedClose'
  | 'feedSeen' | 'feedLike' | 'feedLater' | 'feedUnmark' | 'feedMore' | 'feedLess' | 'call' | 'text'
  | 'ytPlay' | 'ytPause' | 'ytResume' | 'ytNext' | 'ytPrev' | 'ytClose' | 'ytBigger' | 'ytSmaller'
  | 'camera' | 'camPhoto' | 'camRecord' | 'camStop' | 'camFull' | 'camSmall' | 'camZoomIn' | 'camZoomOut' | 'compassOn' | 'compassOff' | 'mapBig' | 'mapSmall' | 'mapSat' | 'mapStd' | 'spNext' | 'spPrev' | 'spPause' | 'spPlay' | 'spConnect' | 'trafficOn' | 'trafficOff' | 'mapZoomIn' | 'mapZoomOut' | 'winMove' | 'winBigger' | 'winSmaller' | 'winReset' | 'canvasMove' | 'canvasBigger' | 'canvasSmaller' | 'canvasReset' | 'sideView' | 'fullView' | 'split' | 'splitSet';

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
  // The iPhone's camera. Before "photos" and "video", which share words with these.
  { id: 'camStop', screen: '12-camera', doing: 'doCamStop', words: {
    en: '(?:stop|end|finish) (?:the )?(?:video )?(?:recording|filming)|(?:end|finish) (?:the )?video|stop (?:the )?camera|stop video recording',
    fr: '(?:arrete[rz]?|stop|termine[rz]?) (?:l |la )?(?:enregistrement|tournage)|(?:arrete[rz]?|stop) de filmer|termine[rz]? la video',
    es: '(?:para[r]?|deten(?:er)?|termina[r]?) (?:de )?grabar|(?:para[r]?|deten(?:er)?|termina[r]?) (?:la )?grabacion|termina[r]? (?:el )?video',
    pt: '(?:para[r]?|termina[r]?) (?:de )?gravar|(?:para[r]?|termina[r]?) (?:a )?gravacao|termina[r]? (?:o )?video',
  } },
  { id: 'camPhoto', screen: '12-camera', doing: 'doCamPhoto', words: {
    en: '(?:take|snap|grab|shoot) (?:a |the |another |one )?(?:photo|picture|pic|snap|shot|snapshot)|photo now|say cheese|capture (?:a |the )?(?:photo|picture|this)',
    fr: '(?:prends?|prenez|prendre|fais|faire) (?:une |la |encore une )?photo|photographie[rz]?|clic clac',
    es: '(?:toma|tomar|saca|sacar|haz|hacer) (?:una |la |otra )?foto|fotografia[r]?',
    pt: '(?:tira|tirar|tire|bate|bater) (?:uma |a |outra )?foto|fotografa[r]?',
  } },
  { id: 'camRecord', screen: '12-camera', doing: 'doCamVideo', words: {
    en: '(?:start|begin) (?:a |the )?(?:video|recording|filming|camera video)|(?:start |begin )?(?:record|film|shoot)(?:ing)? (?:a |the )?video|(?:start |begin )?(?:recording|filming)(?: this| now)?|record (?:this|now)|film (?:this|it|now)',
    fr: '(?:lance[rz]?|commence[rz]?|demarre[rz]?) (?:une |la |l )?(?:video|enregistrement)|filme[rz]?(?: ca)?|enregistre[rz]? (?:une )?video',
    es: '(?:empieza|comienza|inicia)(?:r)? (?:a )?(?:grabar|(?:un |el )?video)|graba(?:r)? (?:un )?video|graba(?:r)?(?: esto)?|filma(?:r)?(?: esto)?',
    pt: '(?:comeca[r]?|inicia[r]?) (?:a )?(?:gravar|(?:um |o )?video)|grava[r]? (?:um )?video|grava[r]?(?: isso)?|filma[r]?(?: isso)?',
  } },
  // The whole picture on the glasses: nudged to where you see best, or resized.
  { id: 'canvasReset', screen: '', doing: 'doCanvasReset', words: {
    en: '(?:reset|center|centre) (?:the )?(?:screen|canvas|everything|display|whole view|picture|hud)|(?:the )?(?:screen|canvas|everything|display|whole view|picture|hud) (?:back to normal|reset)|put (?:the )?(?:screen|canvas|everything|display|whole view|picture|hud) back',
    fr: '(?:recentre[rz]?|reinitialise[rz]?) (?:l |le |la )?(?:ecran|image|tout)|ecran normal',
    es: '(?:centra|restablece)(?:r)? (?:la )?(?:pantalla|imagen|todo)|pantalla normal',
    pt: '(?:centraliza|redefin(?:e|ir))(?:r)? (?:a )?(?:tela|imagem|tudo)|tela normal',
  } },
  { id: 'canvasMove', screen: '', doing: 'doCanvasMove', words: {
    en: '(?:move|shift|nudge|put) (?:the )?(?:screen|canvas|everything|display|whole view|picture|hud) (?:a (?:bit|little) )?(?:more )?(?:up|down|left|right|higher|lower)(?: (?:a (?:bit|little)|more))?|(?:the )?(?:screen|canvas|everything|display|whole view|picture|hud) (?:up|down|left|right|higher|lower)',
    fr: '(?:monte[rz]?|descend(?:s|re|ez)?|deplace[rz]?|decale[rz]?|bouge[rz]?) (?:l |le |la )?(?:ecran|image|tout)(?: un peu)?(?: (?:en haut|en bas|vers le haut|vers le bas|a gauche|a droite|plus haut|plus bas))?',
    es: '(?:sube|baja|mueve|desplaza)(?:r)? (?:la )?(?:pantalla|imagen|todo)(?: un poco)?(?: (?:arriba|abajo|a la izquierda|a la derecha|mas arriba|mas abajo))?',
    pt: '(?:sobe|desce|move|mova|desloca)(?:r)? (?:a )?(?:tela|imagem|tudo)(?: um pouco)?(?: (?:para cima|para baixo|pra cima|pra baixo|para a esquerda|para a direita|mais alto|mais baixo))?',
  } },
  { id: 'canvasSmaller', screen: '', doing: 'doCanvasSmaller', words: {
    en: '(?:make )?(?:the )?(?:screen|canvas|everything|display|whole view|picture|hud) (?:smaller|shrink)|smaller (?:screen|picture)|shrink (?:the )?(?:screen|canvas|everything|display|whole view|picture|hud)',
    fr: '(?:reduis|retreci[rs]?) (?:l |le |la )?(?:ecran|image|tout)|ecran plus petit',
    es: '(?:achica|reduce)(?:r)? (?:la )?(?:pantalla|imagen|todo)|pantalla mas pequena',
    pt: '(?:diminui|reduz)(?:ir)? (?:a )?(?:tela|imagem|tudo)|tela menor',
  } },
  { id: 'canvasBigger', screen: '', doing: 'doCanvasBigger', words: {
    en: '(?:make )?(?:the )?(?:screen|canvas|everything|display|whole view|picture|hud) (?:bigger|larger|grow)|bigger (?:screen|picture)|grow (?:the )?(?:screen|canvas|everything|display|whole view|picture|hud)',
    fr: '(?:agrandi[rs]?) (?:l |le |la )?(?:ecran|image|tout)|ecran plus grand',
    es: '(?:agranda|amplia)(?:r)? (?:la )?(?:pantalla|imagen|todo)|pantalla mas grande',
    pt: '(?:aumenta|amplia)(?:r)? (?:a )?(?:tela|imagem|tudo)|tela maior',
  } },
  // Windows (YouTube, camera, panels): moved and resized by voice, or by dragging on the phone.
  { id: 'winReset', screen: '', doing: 'doWinReset', words: {
    en: '(?:reset|restore) (?:the )?(?:windows?|layout)|windows? back(?: to normal)?|put (?:the )?windows? back',
    fr: '(?:reinitialise[rz]?|remets?) (?:les )?fenetres?(?: en place)?',
    es: '(?:restablece|reinicia|restaura)(?:r)? (?:las )?ventanas?',
    pt: '(?:redefin(?:e|ir)|restaura[r]?) (?:as )?janelas?',
  } },
  { id: 'winMove', screen: '', doing: 'doWinMove', words: {
    en: '(?:move|put|drag|send|place) (?:the )?(?:window|it|this|that|youtube|video|camera|panel|mail|email|box) (?:to |in |on )?(?:the )?(?:(?:top|bottom|upper|lower)(?: (?:left|right))?|left|right|center|centre|middle)(?: corner| side)?',
    fr: '(?:deplace[rz]?|mets?|bouge[rz]?) (?:la )?(?:fenetre|video|camera|boite|ca|le panneau) (?:en |a |au |dans le )?(?:(?:haut|bas)(?: a)?(?: (?:gauche|droite))?|gauche|droite|centre|milieu)',
    es: '(?:mueve|pon|lleva)(?:r)? (?:la )?(?:ventana|camara|video|caja|eso|el panel) (?:a la |al |en el |arriba|abajo)?(?: )?(?:(?:arriba|abajo)(?: a la)?(?: (?:izquierda|derecha))?|izquierda|derecha|centro|medio)?',
    pt: '(?:move|mova|coloca|leva)(?:r)? (?:a )?(?:janela|camera|video|caixa|isso|o painel) (?:para |pra |no |na )?(?:(?:cima|baixo|alto)(?: a| na)?(?: (?:esquerda|direita))?|esquerda|direita|centro|meio)',
  } },
  { id: 'winBigger', screen: '', doing: 'doWinBigger', words: {
    en: '(?:make )?(?:the )?window (?:bigger|larger|grow)|bigger window|grow (?:the )?window',
    fr: '(?:agrandi[rs]?|grossi[rs]?) (?:la )?fenetre|fenetre plus grande',
    es: '(?:agranda|amplia)(?:r)? (?:la )?ventana|ventana mas grande',
    pt: '(?:aumenta|amplia)(?:r)? (?:a )?janela|janela maior',
  } },
  { id: 'winSmaller', screen: '', doing: 'doWinSmaller', words: {
    en: '(?:make )?(?:the )?window (?:smaller|shrink)|smaller window|shrink (?:the )?window',
    fr: '(?:reduis|retreci[rs]?) (?:la )?fenetre|fenetre plus petite',
    es: '(?:achica|reduce)(?:r)? (?:la )?ventana|ventana mas pequena',
    pt: '(?:diminui|reduz)(?:ir)? (?:a )?janela|janela menor',
  } },
  // The camera filling the whole view (everything else on top), or back to its box.
  { id: 'camSmall', screen: '12-camera', doing: 'doCamSmall', words: {
    en: '(?:make (?:the )?)?camera (?:small|smaller|normal|box)|small(?:er)? camera|camera back|shrink (?:the )?camera|exit full camera',
    fr: '(?:mets |remets )?(?:la )?camera (?:en )?petit(?:e)?|petite camera|reduis la camera',
    es: '(?:pon )?(?:la )?camara (?:pequena|chica|normal)|camara pequena|achica la camara',
    pt: '(?:deixa |coloca )?(?:a )?camera (?:pequena|normal)|camera pequena|diminui a camera',
  } },
  { id: 'camFull', screen: '12-camera', doing: 'doCamFull', words: {
    en: '(?:make (?:the )?)?camera (?:full|big|bigger|full ?screen|everywhere)(?: screen)?|full(?: screen)? camera|big camera|camera fill(?: the)? (?:screen|view)',
    fr: '(?:mets )?(?:la )?camera (?:en )?(?:plein ecran|grand(?:e)?)|camera plein ecran|grande camera',
    es: '(?:pon )?(?:la )?camara (?:en )?(?:pantalla completa|grande)|camara completa|camara grande',
    pt: '(?:deixa |coloca )?(?:a )?camera (?:em )?(?:tela cheia|grande)|camera tela cheia|camera grande',
  } },
  // The map window: big / small, closer / further out. Before the camera zoom so "zoom map in" is the map.
  { id: 'mapZoomOut', screen: '', doing: 'doMapZoomOut', words: {
    en: 'zoom(?: the)? map out|zoom out(?: on| of)?(?: the)? map|map zoom out|map (?:further|wider)',
    fr: 'dezoom(?:e[rz]?)? (?:sur )?(?:la )?carte|carte plus (?:loin|large)',
    es: 'aleja(?:r)? (?:el )?mapa|mapa mas (?:lejos|amplio)',
    pt: 'afasta[r]? (?:o )?mapa|mapa mais (?:longe|aberto)',
  } },
  { id: 'mapZoomIn', screen: '', doing: 'doMapZoomIn', words: {
    en: 'zoom(?: the)? map(?: in)?|zoom in(?: on)?(?: the)? map|map zoom(?: in)?|map closer',
    fr: 'zoom(?:e[rz]?)? (?:sur )?(?:la )?carte|carte plus pres',
    es: 'acerca(?:r)? (?:el )?mapa|zoom (?:al |en el )?mapa|mapa mas cerca',
    pt: 'aproxima[r]? (?:o )?mapa|zoom (?:no )?mapa|mapa mais perto',
  } },
  { id: 'trafficOff', screen: '', doing: 'doTrafficOff', words: {
    en: '(?:hide|no|stop|remove|turn off)(?: the)? traffic|traffic off',
    fr: '(?:cache[rz]?|enleve[rz]?|sans|pas de) (?:le )?trafic|trafic (?:off|cache)',
    es: '(?:oculta(?:r)?|quita(?:r)?|sin) (?:el )?trafico|trafico (?:off|oculto)',
    pt: '(?:esconde[r]?|tira[r]?|sem) (?:o )?transito|transito (?:off|escondido)',
  } },
  { id: 'trafficOn', screen: '', doing: 'doTrafficOn', words: {
    en: '(?:show|turn on|add)(?: the)? traffic|traffic on|map traffic',
    fr: '(?:montre[rz]?|affiche[rz]?) (?:le )?trafic',
    es: '(?:muestra(?:r)?) (?:el )?trafico',
    pt: '(?:mostra[r]?) (?:o )?transito',
  } },
  { id: 'mapSat', screen: '', doing: 'doMapSat', words: {
    en: 'satellite(?: map| view)?|map (?:to )?satellite',
    fr: '(?:carte |vue )?satellite',
    es: '(?:mapa |vista )?satelite',
    pt: '(?:mapa |vista )?satelite',
  } },
  { id: 'mapStd', screen: '', doing: 'doMapStd', words: {
    en: '(?:normal|plain|regular|standard|street) map|map (?:normal|plain|standard)|no satellite',
    fr: 'carte (?:normale|standard|simple)|sans satellite',
    es: 'mapa (?:normal|estandar|simple)|sin satelite',
    pt: 'mapa (?:normal|padrao|simples)|sem satelite',
  } },
  { id: 'mapSmall', screen: '', doing: 'doMapSmall', words: {
    en: '(?:small|smaller|little|mini) map|map (?:small|smaller|back)|shrink(?: the)? map|(?:make|put)(?: the)? map (?:small|smaller|back)',
    fr: 'petite carte|carte (?:en )?petit|redui[rst]e? (?:la )?carte|rapetisse[rz]? (?:la )?carte',
    es: 'mapa (?:pequeno|chico)|achica(?:r)? (?:el )?mapa|reduc(?:e|ir) (?:el )?mapa',
    pt: 'mapa pequeno|diminui[r]? (?:o )?mapa',
  } },
  { id: 'mapBig', screen: '', doing: 'doMapBig', words: {
    en: '(?:big|bigger|large|larger|full(?: screen)?) map|map (?:big|bigger|full(?: screen)?)|expand(?: the)? map|(?:make|put)(?: the)? map (?:big|bigger|full screen)',
    fr: 'grande carte|carte (?:en )?(?:grand|plein ecran)|agrandi[rs]? (?:la )?carte',
    es: 'mapa (?:grande|en pantalla completa)|agranda(?:r)? (?:el )?mapa',
    pt: 'mapa (?:grande|em tela cheia)|aumenta[r]? (?:o )?mapa',
  } },
  { id: 'camZoomOut', screen: '12-camera', doing: 'doZoomOut', words: {
    en: 'zoom (?:out|back|reset)|(?:reset|no|stop) zoom|wider|less zoom',
    fr: 'dezoom(?:e[rz]?)?|zoom arriere|moins de zoom|eloigne[rz]?|plus large',
    es: 'alejar|aleja|zoom (?:menos|fuera)|menos zoom|quita(?:r)? (?:el )?zoom|mas amplio',
    pt: 'afasta[r]?|zoom (?:menos|fora)|menos zoom|tira[r]? (?:o )?zoom|mais aberto',
  } },
  { id: 'camZoomIn', screen: '12-camera', doing: 'doZoomIn', words: {
    en: 'zoom(?: in)?(?: more| closer)?|(?:get )?closer|magnify|binoculars',
    fr: 'zoom(?:e[rz]?)?(?: plus)?|rapproche[rz]?|plus pres',
    es: 'zoom(?: mas)?|acerca(?:r)?|mas cerca|ampliar',
    pt: 'zoom(?: mais)?|aproxima[r]?|mais perto|ampliar',
  } },
  // The compass strip at the top: hidden unless asked for.
  { id: 'compassOff', screen: '', doing: 'doCompassOff', words: {
    en: '(?:hide|turn off|close|remove)(?: the)? compass|compass off|no compass',
    fr: '(?:cache[rz]?|eteins|enleve[rz]?) (?:la )?boussole|sans boussole',
    es: '(?:oculta|esconde|apaga|quita)(?:r)? (?:la )?brujula|sin brujula',
    pt: '(?:esconde|oculta|desliga|tira)(?:r)? (?:a )?bussola|sem bussola',
  } },
  { id: 'compassOn', screen: '', doing: 'doCompassOn', words: {
    en: '(?:show|display|turn on|open)(?: me)? (?:the )?compass|compass(?: on| please)?',
    fr: '(?:montre[rz]?|affiche[rz]?|allume[rz]?) (?:la )?boussole|boussole',
    es: '(?:muestra|mostrar|enciende|activa)(?:r)? (?:la )?brujula|brujula',
    pt: '(?:mostra|mostrar|liga|ativa)(?:r)? (?:a )?bussola|bussola',
  } },
  // Two things side by side.
  { id: 'split', screen: '13-split', doing: 'doSplit', words: {
    en: 'split(?: the)? (?:screen|view)|split|two screens|dual (?:screen|view)|side by side|multi ?screen|multiple screens',
    fr: 'ecran (?:partage|divise|scinde)|(?:deux|2) ecrans|cote a cote|multi ?ecran',
    es: 'pantalla (?:dividida|partida)|(?:dos|2) pantallas|lado a lado|multi ?pantalla',
    pt: 'tela (?:dividida|partida)|(?:duas|2) telas|lado a lado|multi ?tela',
  } },
  // The whole HUD shrinks into a corner of the glasses, or fills them again.
  { id: 'sideView', screen: '', doing: 'doSideView', words: {
    en: 'side ?view(?: (?:on the )?(?:left|right|top|bottom))*|(?:make|go|put) (?:it |everything |yo banana )?(?:small|smaller|to the (?:side|corner))|corner view|small view|mini view',
    fr: 'vue (?:de|sur le) cote|vue laterale|petite vue|mode cote|(?:mets|passe)[rz]? (?:tout |la vue )?(?:en petit|sur le cote|dans le coin)',
    es: 'vista lateral|vista (?:pequena|chica)|vista de lado|(?:pon|pasa) (?:todo |la vista )?(?:pequeno|al lado|en la esquina)',
    pt: 'vista lateral|vista pequena|visao lateral|(?:coloca|passa)[r]? (?:tudo |a vista )?(?:pequeno|de lado|no canto)',
  } },
  { id: 'fullView', screen: '', doing: 'doFullView', words: {
    en: 'full ?view|full screen view|(?:make|go|put) (?:it |everything |yo banana )?(?:full|big|bigger) (?:again|view)|normal view|whole view',
    fr: 'vue complete|vue normale|plein ecran|(?:remets|repasse)[rz]? (?:tout )?en grand',
    es: 'vista completa|vista normal|pantalla completa',
    pt: 'vista completa|vista normal|tela cheia|tela inteira',
  } },
  { id: 'camera', screen: '12-camera', doing: 'doCamera', words: {
    en: '(?:open |show |start |turn on )?(?:the )?camera(?! roll)|viewfinder|what i see|live view',
    fr: '(?:ouvre[rz]? |montre[rz]? |allume[rz]? )?(?:la )?camera|appareil photo',
    es: '(?:abre |muestra |enciende |activa )?(?:la )?camara',
    pt: '(?:abre |mostra |liga |ativa )?(?:a )?camera(?! do rolo)',
  } },
  // My Feeds statuses, the same ones the My Feeds app uses. Before "close"/"clear" and "play" ("watch it later").
  { id: 'feedUnmark', screen: '07-my-feeds', doing: 'doFeedUnmark', words: {
    en: 'mark (?:it |this |that )?(?:as )?(?:new|unseen|not seen|unwatched|unread)|unlike(?: it| this)?|remove (?:the )?(?:like|tag|status|mark)|clear (?:the )?(?:tag|status|mark)',
    fr: 'marque[rz]? (?:le |la )?(?:comme )?(?:nouveau|nouvelle|non vue?|non lue?)|je n[\' ]?aime plus|retire[rz]? (?:le )?(?:like|statut|tag|j[\' ]?aime)',
    es: 'marca(?:r|lo|la)? (?:como )?(?:nuevo|nueva|no visto|no vista)|ya no me gusta|quita[r]? (?:el )?(?:me gusta|like|estado)',
    pt: 'marca[r]? (?:como )?(?:novo|nova|nao visto|nao vista)|descurti[r]?|tira[r]? (?:o )?(?:like|status|curtir)',
  } },
  { id: 'feedLater', screen: '07-my-feeds', doing: 'doFeedLater', words: {
    en: 'watch (?:it |this |that )?later|save (?:it |this |that )?(?:for )?later|mark (?:it |this )?(?:as )?(?:watch )?later|later',
    fr: 'plus tard',
    es: 'mas tarde|para (?:despues|luego)|ver(?:lo|la)? (?:despues|luego)',
    pt: 'mais tarde|(?:ver|assistir|assisto) depois|pra depois|para depois',
  } },
  { id: 'feedSeen', screen: '07-my-feeds', doing: 'doFeedSeen', words: {
    en: 'mark (?:it |this |that )?(?:as )?(?:seen|watched|read|done)|(?:i (?:have |ve )?|already )(?:seen|watched) (?:it|this|that)|seen it|already seen|seen',
    fr: 'marque[rz]? (?:le |la )?(?:comme )?(?:vue?|lue?|regardee?)|deja vue?|vue?',
    es: 'marca(?:r|lo|la)? (?:como )?(?:visto|vista|leido|leida)|ya (?:lo |la )?(?:vi|visto|vista)|lo vi|visto|vista',
    pt: 'marca[r]? (?:como )?(?:visto|vista|lido|lida)|ja vi|visto|vista',
  } },
  { id: 'feedLike', screen: '07-my-feeds', doing: 'doFeedLike', words: {
    en: 'like (?:it|this|that|this one|that one|the (?:post|video))|i like (?:it|this)|love (?:it|this)|mark (?:it |this )?(?:as )?liked|thumbs up',
    fr: 'j[\' ]?aime|j[\' ]?adore|aime[rz]? (?:le|la|ca)|like[rz]?|marque[rz]? (?:comme )?aimee?',
    es: 'me gusta|me encanta|dale (?:me gusta|like)|marca(?:r|lo)? (?:como )?(?:me gusta|favorito)',
    pt: 'curti[r]?|curte|gostei|amei|marca[r]? (?:como )?curtido',
  } },
  // Pages of five cards: "show more" / "scroll down" shows cards 6 to 10.
  { id: 'feedLess', screen: '07-my-feeds', doing: 'doFeedLess', words: {
    en: 'scroll up|page up|previous (?:page|five|5)|(?:back|go) to the top|top of the list',
    fr: 'defile[rz]? vers le haut|remonte[rz]?|page precedente|en haut',
    es: 'desplaza[r]? (?:hacia )?arriba|pagina anterior|al principio',
    pt: 'rola[r]? (?:para|pra) cima|pagina anterior|(?:volta[r]? )?(?:pro|para o) (?:topo|inicio)',
  } },
  { id: 'feedMore', screen: '07-my-feeds', doing: 'doFeedMore', words: {
    en: 'scroll(?: down)?|show (?:me )?more|more (?:posts|cards|items|videos)|next (?:page|five|5)|page down|the rest',
    fr: 'defile[rz]?(?: vers le bas)?|descend(?:s|re|ez)?|montre[rz]? (?:en )?plus|plus de (?:posts|cartes|videos)|page suivante',
    es: 'desplaza[r]?(?: hacia)?(?: abajo)?|baja[r]?|muestra(?:me)? mas|mas (?:publicaciones|posts|videos)|pagina siguiente|siguiente pagina',
    pt: 'rola[r]?(?: para baixo| pra baixo)?|mostra[r]? mais|mais (?:posts|cards|videos)|proxima pagina|pagina seguinte',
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
    en: '(?:play|open|watch|show me) (?:it|this|that|this one|that one|the (?:post|video))|(?:play|open|watch) (?:the |number |post |video |card )*(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|one|two|three|four|five|six|seven|eight|nine|ten|\\d{1,2}(?:st|nd|rd|th)?)(?: one| post| video| card)?',
    fr: '(?:joue[rz]?|lance[rz]?|ouvre[rz]?|regarde[rz]?) (?:le|la|ca|celui ci|celle ci|ce post|cette video)|(?:joue[rz]?|lance[rz]?|ouvre[rz]?) (?:le |la |numero )*(?:premier|premiere|deuxieme|second|seconde|troisieme|quatrieme|cinquieme|sixieme|septieme|huitieme|neuvieme|dixieme|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|\\d{1,2})',
    es: '(?:reproduce|pon|abre|mira|ver) (?:lo|la|esto|este|esta|ese|esa|el video|la publicacion)|(?:reproduce|pon|abre) (?:el |la |numero )*(?:primero|primera|segundo|segunda|tercero|tercera|cuarto|cuarta|quinto|quinta|sexto|sexta|septimo|septima|octavo|octava|noveno|novena|decimo|decima|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|\\d{1,2})',
    pt: '(?:toca|toque|abre|abra|assiste|ver|mostra) (?:isso|esse|essa|este|esta|o video|o post)|(?:toca|toque|abre|abra) (?:o |a |numero )*(?:primeiro|primeira|segundo|segunda|terceiro|terceira|quarto|quarta|quinto|quinta|sexto|sexta|setimo|setima|oitavo|oitava|nono|nona|decimo|decima|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|\\d{1,2})',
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
    en: 'you ?tube|video|videos|watch',
    fr: 'you ?tube|videos?|regarde[rz]?',
    es: 'you ?tube|videos?|mira[r]?|ver',
    pt: 'you ?tube|videos?|assisti[r]?|ver',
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
// pip: video apps that can keep playing in a small floating window over Yo Banana (Picture in Picture).
const PHONE_APPS: { name: string; words: string; url: string; pip?: boolean }[] = [
  { name: 'Spotify', words: 'spotify|spot if i|spotty fly', url: 'spotify:' },
  // Only "the YouTube app" leaves Yo Banana: "open YouTube" plays inside it (see youtubeCommand).
  { name: 'YouTube', words: 'you ?tube(?=\\s+app)', url: 'youtube://', pip: true },
  // "open the Netflix app" / "Netflix app" opens the app. Plain "open Netflix" opens netflix.com in
  // Safari instead (x-safari-https stops iOS from handing the link to the app), so the glasses'
  // Side View can be used. iOS 17+; elsewhere it's a normal web link.
  { name: 'Netflix', words: 'netflix(?=\\s+app)', url: 'nflx://', pip: true },
  { name: 'Netflix', words: 'netflix', url: Platform.OS === 'ios' ? 'x-safari-https://www.netflix.com/browse' : 'https://www.netflix.com/browse' },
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
      if (re.test(said)) {
        // "open Spotify" shows the Spotify window; "open the Spotify app" still opens the app.
        if (app.name === 'Spotify' && !/\b(?:app|application|aplicacion|aplicativo)\b/.test(said)) return { id: 'music', screen: '04-music', doing: t.doMusic as string };
        return { id: 'openApp', url: app.url, doing: t.doOpenApp(app.name), ...(app.pip ? { pip: app.name } : {}) };
      }
    }
  }
  return null;
}

const ORDINALS: [RegExp, number][] = [
  // "one" alone is skipped ("play the second one", "this one"); "number one" / "play one" still count.
  [/\b(?:first|1st|premier|premiere|primero|primera|primeiro|primeira|(?:number|numero|play|open|toca|abre|joue|ouvre|reproduce|pon) (?:one|un|une|uno|una|um|uma))\b/, 0],
  [/\b(?:second|2nd|two|deuxieme|seconde?|deux|segundo|segunda|dos|dois|duas)\b/, 1],
  [/\b(?:third|3rd|three|troisieme|trois|tercero|tercera|tres)\b/, 2],
  [/\b(?:fourth|4th|four|quatrieme|quatre|cuarto|cuarta|cuatro|quarto|quarta|quatro)\b/, 3],
  [/\b(?:fifth|5th|five|cinquieme|cinq|quinto|quinta|cinco)\b/, 4],
  [/\b(?:sixth|six|sixieme|sexto|sexta|seis)\b/, 5],
  [/\b(?:seventh|seven|septieme|sept|septimo|septima|siete|setimo|setima|sete)\b/, 6],
  [/\b(?:eighth|eight|huitieme|huit|octavo|octava|ocho|oitavo|oitava|oito)\b/, 7],
  [/\b(?:ninth|nine|neuvieme|neuf|noveno|novena|nueve|nono|nona|nove)\b/, 8],
  [/\b(?:tenth|ten|dixieme|dix|decimo|decima|diez|dez)\b/, 9],
];
/** "play the second one" → 1, "play number 7" → 6. Undefined when no number was said ("play it"). */
function ordinalIn(raw: string): number | undefined {
  const said = ` ${tidy(raw)} `;
  const digits = /\b(\d{1,2})(?:st|nd|rd|th)?\b/.exec(said);
  if (digits && +digits[1] >= 1) return +digits[1] - 1;
  for (const [re, i] of ORDINALS) if (re.test(said)) return i;
  return undefined;
}

// "Ask …": everything after it goes to the AI, whatever words it contains.
const ASK_LEAD: Record<Lang, string> = {
  en: "(?:ask|question|hey ai)(?:\\s+(?:the\\s+)?(?:ai|a i))?",
  fr: "(?:demande[rz]?|question)(?:\\s+(?:(?:a|pour)\\s+)?(?:l\\s*ia|l\\s*i\\s*a))?",
  es: "(?:pregunta(?:r|le)?)(?:\\s+(?:a\\s+)?(?:la\\s+)?ia)?",
  pt: "(?:pergunta(?:r)?)(?:\\s+(?:pra|para|a)?\\s*(?:a\\s+)?ia)?",
};
// A question that starts like one ("what time does…", "where is…").
const QUESTION_LEAD: Record<Lang, string> = {
  en: "what|what's|whats|who|why|how|when|where|which|is there|are there|can you|could you|do you|does|tell me|find me|find a|recommend",
  fr: "qu est ce|quel|quelle|quels|quelles|qui|pourquoi|comment|quand|ou|combien|est ce|dis moi|trouve moi|recommande",
  es: "que|cual|cuales|quien|por que|como|cuando|donde|cuanto|cuantos|hay|dime|buscame|encuentra|recomienda",
  pt: "o que|qual|quais|quem|por que|como|quando|onde|quanto|quantos|tem|existe|me diga|me fala|encontra|recomenda",
};

/** The question in "ask <question>", or "" for a bare "ask", or null when it doesn't start with "ask". */
function askLead(raw: string, lang: Lang): string | null {
  for (const l of lang === 'en' ? ['en'] as Lang[] : [lang, 'en'] as Lang[]) {
    const m = new RegExp(`^\\s*${ASK_LEAD[l]}\\b`).exec(norm(raw));
    if (m) return raw.slice(m[0].length).replace(/^[\s,.:;!?-]+/, '').trim();
  }
  return null;
}

/** True when what you are saying sounds like a question (Yo Banana then waits a little longer before acting). */
export function soundsLikeQuestion(raw: string, lang: Lang): boolean {
  if (askLead(raw, lang) !== null) return true;
  const said = tidy(raw);
  return [lang, 'en'].some(l => new RegExp(`^(?:${QUESTION_LEAD[l as Lang]})\\b`).test(said));
}

// ---- Calls and texts ------------------------------------------------------
// The verb must open the command: "call Mom", "appelle Marie", "llama a Ana", "liga pro João".
// Group 1 (optional) names the app when the verb says it ("whatsapp Ana", "facetime Paul").
const CALL_VERB: Record<Lang, string> = {
  en: "(?:please\\s+)?(?:(facetime)(?:\\s+audio)?|(?:make\\s+a\\s+)?(?:(whatsapp)\\s+)?(?:call|phone|ring|dial)(?:\\s+to)?)",
  fr: "(?:(facetime)|(?:passe[rz]?\\s+un\\s+)?(?:appel(?:\\s+(whatsapp))?\\s+a|appelle[rz]?|telephone[rz]?(?:\\s+a)?))",
  es: "(?:(facetime)(?:\\s+a)?|(?:haz\\s+una\\s+)?(?:llamada(?:\\s+de\\s+(whatsapp))?\\s+a|llama(?:r|le)?(?:\\s+a)?|marca(?:r|le)?(?:\\s+a)?|telefonea(?:r)?(?:\\s+a)?))",
  pt: "(?:(facetime)(?:\\s+(?:com|pra|para|pro))?|(?:faz\\s+uma\\s+)?(?:ligacao(?:\\s+de\\s+(whatsapp))?\\s+(?:pra|para|pro|ao|a)|liga(?:r)?(?:\\s+(?:pra|para|pro|pro|ao|a|pra\\s+a|para\\s+o|para\\s+a))?|telefona(?:r)?(?:\\s+(?:pra|para|pro))?))",
};
const TEXT_VERB: Record<Lang, string> = {
  en: "(?:please\\s+)?(?:send\\s+(?:a\\s+|an\\s+)?(?:(whatsapp)|(imessage)|text|sms|message)(?:\\s+message)?\\s+to|(whatsapp)|(imessage)|text|sms|message|tell(?!\\s+(?:me|us)\\b)|send)",
  fr: "(?:envoie[rz]?\\s+(?:un\\s+|une\\s+)?(?:(whatsapp)|(imessage)|message|texto|sms|texte)(?:\\s+(?:(whatsapp)))?\\s+a|ecri[st](?:\\s+a)?|textote[rz]?|dis\\s+a)",
  es: "(?:(?:manda|envia)(?:r|le)?\\s+(?:un\\s+)?(?:(whatsapp)|(imessage)|mensaje|texto|sms)(?:\\s+de\\s+(whatsapp))?\\s+a|escribe(?:le)?\\s+a|dile\\s+a)",
  pt: "(?:(?:manda|envia)(?:r)?\\s+(?:uma\\s+|um\\s+)?(?:(whatsapp|zap)|(imessage)|mensagem|texto|sms)(?:\\s+(?:no|pelo)\\s+(whatsapp|zap))?\\s+(?:pra|para|pro|ao|a)|escreve(?:r)?\\s+(?:pra|para|pro)|fala(?:r)?\\s+(?:pra|para|pro)|diz(?:er)?\\s+(?:pra|para|pro))",
};
// What separates the person from the message: "text Paul saying I'm late".
const BODY_SEP: Record<Lang, string> = {
  en: "saying|that says|to say|and say|and tell (?:him|her|them)|that",
  fr: "en disant|disant|pour dire|qui dit|que",
  es: "diciendo|que diga|que dice|que",
  pt: "dizendo|falando|que diz|que",
};
// "on WhatsApp", "par iMessage", "por WhatsApp", "pelo zap" at the end of the name or message.
const VIA_TAIL = "(?:on|with|via|through|by|using|in|over|sur|par|avec|en|por|pelo|pela|no|na|com)\\s+(?:(whats\\s*app|zap)|(i\\s*message|messages|sms|text(?:o)?)|(facetime))";
// "a text" / "a message" left in the name: "send Paul a text saying hi".
const NAME_TAIL = "\\s+(?:a|an|un|une|uma|um)\\s+(?:text|message|whatsapp|imessage|texto|mensaje|mensagem|sms)$";
// Spoken digits, for numbers the recogniser writes as words ("seven eight zero …").
const DIGIT_WORDS: Record<string, string> = {
  zero: '0', oh: '0', o: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
  un: '1', une: '1', deux: '2', trois: '3', quatre: '4', cinq: '5', sept: '7', huit: '8', neuf: '9',
  cero: '0', uno: '1', dos: '2', tres: '3', cuatro: '4', cinco: '5', seis: '6', siete: '7', ocho: '8', nueve: '9',
  um: '1', dois: '2', quatro: '4', sete: '7', oito: '8', nove: '9',
};

/** "seven eight zero 555 12 34" → "7805551234"; returns the text unchanged when it isn't a number. */
export function spokenNumber(who: string): string | null {
  const parts = tidy(who).split(' ').filter(Boolean);
  if (!parts.length) return null;
  let out = /^\s*\+/.test(who) ? '+' : '';
  for (const w of parts) {
    if (/^\d+$/.test(w)) out += w;
    else if (DIGIT_WORDS[w]) out += DIGIT_WORDS[w];
    else if (w === 'plus') out += out ? '' : '+';
    else return null;
  }
  return out.replace(/\D/g, '').length >= 3 ? out : null;
}

const cut = (raw: string, from: number, to?: number) => raw.slice(from, to).replace(/^[\s,.:;!?-]+|[\s,.:;!?-]+$/g, '');

/** "call Mom", "text Paul saying I'm late on WhatsApp", "WhatsApp Ana I'm here". Null when it isn't a call or text. */
export function commsCommand(raw: string, lang: Lang, t: Strings): Action | null {
  const n = norm(raw);
  for (const l of lang === 'en' ? ['en'] as Lang[] : [lang, 'en'] as Lang[]) {
    for (const kind of ['call', 'text'] as const) {
      const m = new RegExp(`^\\s*(?:${kind === 'call' ? CALL_VERB[l] : TEXT_VERB[l]})\\s+(?=\\S)`).exec(n);
      if (!m) continue;
      const named = m.slice(1).filter(Boolean).map(x => x.replace(/\s/g, ''));
      let via: Via = kind === 'call' ? 'phone' : 'sms';
      if (named.some(x => x === 'whatsapp' || x === 'zap')) via = 'whatsapp';
      else if (named.includes('facetime')) via = 'facetime';
      // Split "who" from "body" on the first separator word (texts only).
      const start = m[0].length;
      const end = raw.trimEnd().length;
      const sep = kind === 'text' ? new RegExp(`\\s(?:${BODY_SEP[l]})\\s`).exec(n.slice(start, end)) : null;
      let whoEnd = sep ? start + sep.index : end;
      const bodyStart = sep ? start + sep.index + sep[0].length : -1;
      let bodyEnd = end;
      // "on WhatsApp" at the end of the name, or of the message.
      const tail = (from: number, to: number) => {
        const v = new RegExp(`\\s${VIA_TAIL}\\s*$`).exec(n.slice(0, to));
        if (!v || v.index < from) return null;
        via = v[1] ? 'whatsapp' : v[3] && kind === 'call' ? 'facetime' : kind === 'call' ? 'phone' : 'sms';
        return v.index;
      };
      if (sep) bodyEnd = tail(bodyStart - 1, end) ?? end;
      whoEnd = tail(start - 1, whoEnd) ?? whoEnd;
      const nt = new RegExp(NAME_TAIL).exec(n.slice(start, whoEnd).trimEnd());
      if (nt) whoEnd = start + nt.index;
      const body = sep ? cut(raw, bodyStart, bodyEnd) : undefined;
      const who = cut(raw, start, whoEnd);
      if (!who) return null;
      const comms: Comms = { kind, via, who, body: body || undefined };
      const doing = via === 'facetime' ? t.doFaceTime(who) : kind === 'call' ? t.doCall(who) : t.doText(who);
      return { id: kind, doing, comms };
    }
  }
  return null;
}


// ---- YouTube inside Yo Banana ----------------------------------------------
const YT = 'you\\s*tube';
// "play lofi music on YouTube", "joue Daft Punk sur YouTube", "pon salsa en YouTube", "toca samba no YouTube".
const YT_VERB_ON: Record<Lang, string> = {
  en: '(?:please\\s+)?(?:play|watch|put\\s+on|show\\s+me|find(?:\\s+me)?|search(?:\\s+for)?|look\\s+up|open)',
  fr: '(?:joue[rz]?|mets|met|lance[rz]?|regarde[rz]?|cherche[rz]?|montre[rz]?(?:\\s+moi)?|trouve[rz]?(?:\\s+moi)?)',
  es: '(?:pon(?:me)?|reproduce|busca(?:r|me)?|mira[r]?|ver|muestra(?:me)?|encuentra(?:me)?)',
  pt: '(?:toca[r]?|toque|coloca[r]?|bota[r]?|busca[r]?|pesquisa[r]?|procura[r]?|assisti[r]?|ver|mostra[r]?|me\\s+mostra)',
};
const YT_ON: Record<Lang, string> = { en: '(?:on|in|from)', fr: '(?:sur|dans)', es: '(?:en|de)', pt: '(?:no|do|pelo|na)' };
// "YouTube cat videos", "search YouTube for …", "open YouTube and play …".
const YT_LEAD: Record<Lang, string> = {
  en: '(?:(?:open|search|on)\\s+)?' + YT + '(?:\\s+and)?(?:\\s+search)?(?:\\s+for)?(?:\\s+play)?',
  fr: '(?:(?:ouvre[rz]?|cherche[rz]?\\s+sur|sur)\\s+)?' + YT + '(?:\\s+et)?(?:\\s+(?:cherche|joue|mets))?',
  es: '(?:(?:abre|busca\\s+en|en)\\s+)?' + YT + '(?:\\s+y)?(?:\\s+(?:busca|pon|reproduce))?',
  pt: '(?:(?:abre|abra|pesquisa\\s+no|busca\\s+no|no)\\s+)?' + YT + '(?:\\s+e)?(?:\\s+(?:pesquisa|busca|toca|coloca))?',
};
// Words left over that are not a real search ("YouTube please", "open YouTube now").
const YT_EMPTY = /^(?:please|now|home|app|the app|stp|s il te plait|por favor|agora|ahora|maintenant|video|videos)?$/;

/**
 * "play <something> on YouTube" → search YouTube and play the first video inside Yo Banana.
 * Returns null when YouTube isn't named with something to look for (a bare "YouTube" opens YouTube's home page).
 */
export function youtubeCommand(raw: string, lang: Lang, t: Strings): Action | null {
  const n = norm(raw);
  const end = raw.trimEnd().length;
  for (const l of lang === 'en' ? ['en'] as Lang[] : [lang, 'en'] as Lang[]) {
    let from = -1, to = -1;
    const on = new RegExp(`^\\s*${YT_VERB_ON[l]}\\s+(.+?)\\s+${YT_ON[l]}\\s+(?:the\\s+|o\\s+|le\\s+)?${YT}(?:\\s+music)?(?:\\s+(?:please|por favor|stp))?\\s*$`).exec(n);
    if (on) {
      // The search words come right after the verb ("play ⟨lofi music⟩ on YouTube"); norm() keeps positions.
      from = new RegExp(`^\\s*${YT_VERB_ON[l]}\\s+`).exec(n)![0].length;
      to = from + on[1].length;
    } else {
      const lead = new RegExp(`^\\s*${YT_LEAD[l]}\\b`).exec(n);
      if (lead) { from = lead[0].length; to = end; }
    }
    if (from < 0) continue;
    const query = cut(raw, from, to);
    if (YT_EMPTY.test(tidy(query))) return null;
    if (/^app\b/.test(tidy(query))) return null; // "YouTube app": the phone's own app
    return { id: 'ytPlay', screen: '05-youtube-corner', query, doing: t.doYtSearch(query) };
  }
  return null;
}

// Short words that control the YouTube video while it is on screen.
const YT_CONTROLS: { id: CommandId; doing: keyof Strings; words: Record<Lang, string> }[] = [
  { id: 'ytPause', doing: 'doYtPause', words: {
    en: 'pause(?: it| the video| video)?|hold on|wait',
    fr: 'pause|mets? (?:en )?pause',
    es: 'pausa(?:r|lo)?|pon pausa',
    pt: 'pausa[r]?|pausa o video',
  } },
  { id: 'ytResume', doing: 'doYtResume', words: {
    en: '(?:play|resume|continue|unpause|keep (?:playing|going))(?: it| the video| video)?|go on',
    fr: 'reprends|reprendre|continue[rz]?|joue[rz]?|lecture',
    es: 'continua[r]?|reanuda[r]?|sigue|reproduce|play',
    pt: 'continua[r]?|retoma[r]?|toca|play|volta a tocar',
  } },
  { id: 'ytNext', doing: 'doYtNext', words: {
    en: 'next(?: one| video)?|skip(?: it| this| video)?|another one|something else',
    fr: '(?:video )?suivante?|autre video|passe[rz]?',
    es: '(?:el )?siguiente(?: video)?|otro video|salta[r]?',
    pt: '(?:o )?proximo(?: video)?|outro video|pula[r]?',
  } },
  { id: 'ytPrev', doing: 'doYtPrev', words: {
    en: 'previous(?: one| video)?|go back|last one|back',
    fr: '(?:video )?precedente?|retour',
    es: '(?:el )?anterior(?: video)?|atras',
    pt: '(?:o )?anterior(?: video)?|volta[r]?',
  } },
  { id: 'ytBigger', doing: 'doYtBigger', words: {
    en: '(?:make it |go )?(?:bigger|larger|big|full ?screen|full size)|(?:maximi[sz]e|enlarge|zoom in)(?: it| the video)?',
    fr: '(?:en )?plus grand|agrandi[rst]?(?: la video)?|plein ecran|en grand',
    es: '(?:mas )?grande|agranda(?:r|lo)?|pantalla completa',
    pt: 'maior|aumenta[r]?|tela cheia|grande',
  } },
  { id: 'ytSmaller', doing: 'doYtSmaller', words: {
    en: '(?:make it |go )?(?:smaller|small|little)|(?:minimi[sz]e|shrink|zoom out)(?: it| the video)?|(?:to the |in the )?corner',
    fr: '(?:en )?plus petit|reduis|reduire|dans le coin|en petit',
    es: '(?:mas )?pequen[oa]|achica(?:r|lo)?|reduce|en la esquina',
    pt: 'menor|diminui[r]?|pequeno|no canto',
  } },
  { id: 'ytClose', doing: 'doYtClose', words: {
    en: '(?:close|stop|exit|quit|hide)(?: it| the video| video| you ?tube)?',
    fr: '(?:ferme[rz]?|arrete[rz]?|stop|quitte[rz]?|cache[rz]?)(?: la video| you ?tube)?',
    es: '(?:cierra(?:lo)?|para(?:lo)?|detener|deten|stop|sal|oculta)(?: el video| you ?tube)?',
    pt: '(?:fecha[r]?|para[r]?|stop|sai[r]?|esconde[r]?)(?: o video| o you ?tube)?',
  } },
];

const PANE_WORDS: [Pane, RegExp][] = [
  ['youtube', /\b(?:you ?tube|videos?)\b/],
  ['feeds', /\b(?:my feeds?|feeds?|flux|actus?|actualites|noticias|news)\b/],
  ['ask', /\b(?:ask ai|ai|a i|ia|chat|assistant)\b/],
  ['travel', /\b(?:travel ?one|travel|trips?|voyages?|viajes?|viage[mn]s?)\b/],
  ['photos', /\b(?:photos?|pictures?|fotos?|images?|imagens|galle?ry|galerie|galeria)\b/],
  ['mail', /\b(?:e ?mails?|mails?|gmail|courriels?|correos?)\b/],
  ['camera', /\b(?:camera|camara)\b/],
];

/** "put YouTube on the left", "Ask AI on the right", "feeds à droite": fills one half of the split screen. */
function splitCommand(raw: string, t: Strings): Action | null {
  const s = ` ${tidy(raw)} `;
  if (s.trim().split(' ').length > 8) return null;
  // "move YouTube to the bottom right" moves the window, it doesn't fill a half.
  if (/^ (?:move|drag|put it|deplace|bouge|mueve|lleva|move|mova|leva)\b/.test(s) || /\b(?:top|bottom|upper|lower|corner|haut|bas|coin|arriba|abajo|esquina|cima|baixo|canto)\b/.test(s)) return null;
  const left = /\b(?:left|gauche|izquierda|esquerda)\b/.test(s);
  const right = /\b(?:right|droite|derecha|direita)\b/.test(s);
  if (left === right) return null;
  const hit = PANE_WORDS.find(([, re]) => re.test(s));
  if (!hit) return null;
  return { id: 'splitSet', screen: '13-split', pane: hit[0], side: left ? 'left' : 'right', doing: t.doSplit };
}

/** "pause", "next", "bigger", "close": only while YouTube is on screen. */
function youtubeControl(raw: string, lang: Lang, t: Strings): Action | null {
  const said = tidy(raw).replace(/^(?:please|por favor|stp)\s+|\s+(?:please|por favor|stp)$/g, '');
  if (!said || said.split(' ').length > 5) return null;
  for (const l of lang === 'en' ? ['en'] as Lang[] : [lang, 'en'] as Lang[]) {
    for (const c of YT_CONTROLS) {
      if (new RegExp(`^(?:${c.words[l]})$`).test(said)) return { id: c.id, screen: '05-youtube-corner', doing: t[c.doing] as string };
    }
  }
  return null;
}

const words = (raw: string) => tidy(raw).split(' ').filter(Boolean).length;

/**
 * Spotify: "next song", "pause the music", "connect Spotify" work anywhere; on the
 * Spotify screen a short "next", "pause", "play" or "back" is enough.
 */
const SP_CONTROLS: { id: CommandId; doing: keyof Strings; any: Record<Lang, string>; short: Record<Lang, string> }[] = [
  { id: 'spConnect', doing: 'doSpConnect',
    any: { en: '(?:connect|link|sign in to|log in to|login to)(?: my)? spotify', fr: '(?:connecte[rz]?|lie[rz]?) (?:mon )?spotify', es: '(?:conecta(?:r)?|vincula(?:r)?) (?:mi )?spotify', pt: '(?:conecta[r]?|liga[r]?) (?:o |meu )?spotify' },
    short: { en: 'connect|sign in', fr: 'connecte[rz]?', es: 'conecta(?:r)?', pt: 'conecta[r]?' } },
  { id: 'spNext', doing: 'doSpNext',
    any: { en: '(?:next|skip)(?: the)? (?:song|track)|skip(?: this)? song|next on spotify', fr: '(?:chanson|morceau|piste) suivante?|passe[rz]? (?:la )?chanson', es: '(?:siguiente|proxima) cancion|cancion siguiente|salta(?:r)? (?:la )?cancion', pt: 'proxima (?:musica|faixa)|pula[r]? (?:a )?musica' },
    short: { en: 'next|skip|skip it', fr: 'suivante?|passe[rz]?', es: 'siguiente|salta(?:r)?', pt: 'proxima|pula[r]?' } },
  { id: 'spPrev', doing: 'doSpPrev',
    any: { en: '(?:previous|last)(?: the)? (?:song|track)|go back a song|song before', fr: '(?:chanson|morceau|piste) precedente', es: 'cancion anterior|anterior cancion', pt: 'musica anterior|faixa anterior' },
    short: { en: 'previous|back|go back', fr: 'precedente?|retour', es: 'anterior|atras', pt: 'anterior|volta[r]?' } },
  { id: 'spPause', doing: 'doSpPause',
    any: { en: '(?:pause|stop)(?: the)? (?:music|song|spotify)', fr: '(?:mets? )?(?:en )?pause (?:la )?musique|arrete[rz]? la musique', es: '(?:pausa(?:r)?|para(?:r)?|deten) (?:la )?musica', pt: '(?:pausa[r]?|para[r]?) (?:a )?musica' },
    short: { en: 'pause|stop|pause it', fr: 'pause|arrete[rz]?', es: 'pausa(?:r)?|para', pt: 'pausa[r]?|para' } },
  { id: 'spPlay', doing: 'doSpPlay',
    any: { en: '(?:play|resume|start)(?: the)? (?:music|spotify)|play spotify', fr: '(?:joue[rz]?|reprends|remets) (?:la )?musique', es: '(?:pon|reproduce|reanuda(?:r)?) (?:la )?musica', pt: '(?:toca[r]?|retoma[r]?|volta) (?:a )?musica' },
    short: { en: 'play|resume|play it|continue', fr: 'joue[rz]?|reprends|lecture', es: 'reproduce|reanuda(?:r)?|sigue|play', pt: 'toca[r]?|retoma[r]?|play' } },
];
function spotifyControl(raw: string, lang: Lang, t: Strings, onScreen: boolean): Action | null {
  const said = tidy(raw).replace(/^(?:please|por favor|stp)\s+|\s+(?:please|por favor|stp)$/g, '');
  if (!said || said.split(' ').length > 7) return null;
  for (const l of lang === 'en' ? ['en'] as Lang[] : [lang, 'en'] as Lang[]) {
    for (const c of SP_CONTROLS) {
      if (new RegExp(`^(?:${c.any[l]})$`).test(said) || (onScreen && new RegExp(`^(?:${c.short[l]})$`).test(said))) {
        return { id: c.id, screen: '04-music', doing: t[c.doing] as string };
      }
    }
  }
  return null;
}

/** Maps a command (the words after the wake phrase) to an action, or null if not understood. */
export function parseCommand(raw: string, lang: Lang, t: Strings, aliases: Aliases = {}, ctx: Context = {}): Action | null {
  // While a video is recording, a short "stop" / "stop video" / "cut" ends it.
  if (ctx.recording && /^(?:please )?(?:stop|cut|end|finish|done|arrete[rz]?|stop|coupe[rz]?|para[r]?|deten|corta[r]?|termina[r]?)(?: (?:it|the video|video|recording|la video|el video|o video|a gravacao))?(?: please)?$/.test(tidy(raw))) {
    return { id: 'camStop', screen: '12-camera', doing: t.doCamStop };
  }
  // While a YouTube video is on screen, "pause", "next" or "close" control it.
  if (ctx.youtube) {
    const ctl = youtubeControl(raw, lang, t);
    if (ctl) return ctl;
  }
  // Spotify: "next song", "pause the music"; on its screen also "next", "pause", "play".
  const sp = spotifyControl(raw, lang, t, !!ctx.music);
  if (sp) return sp;
  // "YouTube on the left": one half of the split screen.
  const half = splitCommand(raw, t);
  if (half) return half;
  const lead = askLead(raw, lang);
  if (lead !== null) return { id: 'ask', screen: '09-ask-ai', doing: t.doAsk, question: lead || undefined };
  // "play lofi music on YouTube": plays inside Yo Banana.
  const yt = youtubeCommand(raw, lang, t);
  if (yt) return yt;
  // "call Mom" / "text Paul saying …": before the question check, so "text Ana what time is dinner" is a text.
  const comms = commsCommand(raw, lang, t);
  if (comms) return comms;
  // A longer question goes to the AI even when one of its words is also a command ("how do I clear…").
  if (words(raw) >= 4 && soundsLikeQuestion(raw, lang)) return { id: 'ask', screen: '09-ask-ai', doing: t.doAsk, question: raw.trim() };
  const wake = wakeCommand(raw, lang, t);
  if (wake) return wake;
  const app = openAppCommand(raw, lang, t);
  if (app) return app;
  // A clear built-in command wins; then what training learned; the generic "open/apps" comes last.
  const builtIn = matchBuiltIn(raw, lang);
  const id = (builtIn && builtIn !== 'apps' ? builtIn : null) ?? matchAlias(raw, aliases) ?? builtIn;
  const r = id && RULES.find(x => x.id === id);
  if (!r) {
    // Not a command, but a sentence: treat it as a question for the AI (also follow-ups like "and on Sunday?").
    return words(raw) >= 3 ? { id: 'ask', screen: '09-ask-ai', doing: t.doAsk, question: raw.trim() } : null;
  }
  const action: Action = { id: r.id, screen: r.screen, doing: t[r.doing] as string };
  if (r.id === 'feedPlay') action.index = ordinalIn(raw);
  if (r.id === 'sideView') action.corner = cornerIn(raw);
  if (r.id === 'winMove') action.spot = spotIn(raw);
  if (r.id === 'canvasMove') action.nudge = nudgeIn(raw);
  if (r.id === 'ask' && words(raw) >= 2) action.question = raw.trim();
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
