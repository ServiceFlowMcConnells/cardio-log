// The daily quote: Stoic lines about drive and discipline, from public-domain translations, with their sources.
// Nothing about death, fear, worry or hunger. One quote a day; the whole list goes round before any repeats.
import { useEffect, useState } from "react";
import { todayYmd } from "./nutrition";

import type { QuoteStyle } from "./types";

/** A quote. Japanese ones also carry the word itself: kanji, its romanised reading, and the literal meaning. */
export interface Quote { text: string; by: string; src: string; jp?: { kanji: string; romaji: string; meaning: string } }

export const QUOTES: Quote[] = [
  { text: "Waste no more time arguing what a good man should be. Be one.", by: "Marcus Aurelius", src: "Meditations 10.16" },
  { text: "The impediment to action advances action. What stands in the way becomes the way.", by: "Marcus Aurelius", src: "Meditations 5.20" },
  { text: "At dawn, when you are slow to rise, tell yourself: I am rising to do the work of a human being.", by: "Marcus Aurelius", src: "Meditations 5.1" },
  { text: "Be like the headland against which the waves continually break; it stands firm.", by: "Marcus Aurelius", src: "Meditations 4.49" },
  { text: "Look within. Within is the source of strength, which will always rise up if you keep digging.", by: "Marcus Aurelius", src: "Meditations 7.59" },
  { text: "Every hour, give your full attention to the task in hand, and do it with dignity.", by: "Marcus Aurelius", src: "Meditations 2.5" },
  { text: "If it is not right, do not do it; if it is not true, do not say it.", by: "Marcus Aurelius", src: "Meditations 12.17" },
  { text: "Confine yourself to the present.", by: "Marcus Aurelius", src: "Meditations 7.29" },
  { text: "Such as are your habitual thoughts, such also will be the character of your mind.", by: "Marcus Aurelius", src: "Meditations 5.16" },
  { text: "Love the art you have learned, and rest in it.", by: "Marcus Aurelius", src: "Meditations 4.31" },
  { text: "Occupy yourself with few things, and do them well.", by: "Marcus Aurelius", src: "Meditations 4.24" },
  { text: "Hold every hour in your grasp. Lay hold of today's task, and you will not need to depend so much upon tomorrow's.", by: "Seneca", src: "Letters 1" },
  { text: "It is not because things are difficult that we do not dare; it is because we do not dare that they are difficult.", by: "Seneca", src: "Letters 104" },
  { text: "No man was ever wise by chance.", by: "Seneca", src: "Letters 76" },
  { text: "As long as you live, keep learning how to live.", by: "Seneca", src: "Letters 76" },
  { text: "Fire tests gold; hardship tests strong men.", by: "Seneca", src: "On Providence 5" },
  { text: "Associate with those who will make a better man of you.", by: "Seneca", src: "Letters 7" },
  { text: "What progress have I made? I have begun to be a friend to myself.", by: "Seneca", src: "Letters 6" },
  { text: "Count each separate day as a separate life.", by: "Seneca", src: "Letters 101" },
  { text: "Begin at once to live.", by: "Seneca", src: "Letters 101" },
  { text: "He who is everywhere is nowhere.", by: "Seneca", src: "Letters 2" },
  { text: "Most powerful is he who has himself in his own power.", by: "Seneca", src: "Letters 90" },
  { text: "Nothing is so hard and steep that the human mind cannot conquer it.", by: "Seneca", src: "On Anger 2.12" },
  { text: "Things that were hard to bear are sweet to remember.", by: "Seneca", src: "Hercules Furens" },
  { text: "If a man does not know to which port he is sailing, no wind is favourable.", by: "Seneca", src: "Letters 71" },
  { text: "First say to yourself what you would be; then do what you have to do.", by: "Epictetus", src: "Discourses 3.23" },
  { text: "No great thing is created suddenly.", by: "Epictetus", src: "Discourses 1.15" },
  { text: "How long will you wait before you demand the best of yourself?", by: "Epictetus", src: "Enchiridion 51" },
  { text: "Every habit is strengthened by its own actions: walking by walking, running by running.", by: "Epictetus", src: "Discourses 2.18" },
  { text: "It is difficulties that show what men are.", by: "Epictetus", src: "Discourses 1.24" },
  { text: "Don't explain your philosophy. Embody it.", by: "Epictetus", src: "after Enchiridion 46" },
  { text: "No man is free who is not master of himself.", by: "Epictetus", src: "Fragments" },
  { text: "Practise yourself in little things, and from there go on to greater.", by: "Epictetus", src: "Discourses 1.18" },
  { text: "If you would be a good reader, read; if a writer, write.", by: "Epictetus", src: "Discourses 2.18" },
  { text: "Make the best use of what is in your power, and take the rest as it comes.", by: "Epictetus", src: "Discourses 1.1" },
  { text: "Seek the good not in outside things, but in yourself.", by: "Epictetus", src: "Discourses 3.24" },
  { text: "Persist and resist.", by: "Epictetus", src: "in Aulus Gellius 17.19" },
  { text: "Virtue is not theory alone, but practice.", by: "Musonius Rufus", src: "Lectures 6" },
  { text: "Do something good with hard work, and the labour passes quickly, but the good endures.", by: "Musonius Rufus", src: "Fragment 51" },
  { text: "Well-being is attained little by little, and is no little thing itself.", by: "Zeno", src: "in Diogenes Laertius 7.26" },
];

// Japanese words on discipline, in the spirit of budō, kept short (four characters at most). Musashi's lines are from The Book of Five Rings
// and the Dokkōdō (1645): the Japanese is public domain, the English renderings here are our own, so they're marked
// "after". Interpretations of a concept are credited to the concept, never to a person. Same rules as above.
const JP = (kanji: string, romaji: string, meaning: string, text: string, by: string, src: string): Quote => ({ text, by, src, jp: { kanji, romaji, meaning } });
export const JAPANESE: Quote[] = [
  JP("克己心", "Kokkishin", "a mind that conquers the self", "The most worthy opponent is yourself.", "Japanese concept", "Budō"),
  JP("鍛錬", "Tanren", "forging and refining", "A thousand days of practice to forge, ten thousand days to refine.", "Miyamoto Musashi", "after The Book of Five Rings"),
  JP("平常心", "Heijōshin", "everyday mind", "Let your mind in the hardest moment be no different from your mind on an ordinary day.", "Miyamoto Musashi", "after The Book of Five Rings"),
  JP("初心", "Shoshin", "beginner's mind", "Come to a familiar lift as if learning it for the first time.", "Japanese concept", "Zen"),
  JP("不動心", "Fudōshin", "immovable mind", "Stay steady. Let nothing knock you off the path.", "Japanese concept", "Budō"),
  JP("残心", "Zanshin", "remaining mind", "Finish every rep with the attention you started it with.", "Japanese concept", "Budō"),
  JP("無心", "Mushin", "no mind", "Train until the movement needs no thought.", "Japanese concept", "Zen"),
  JP("修行", "Shugyō", "disciplined practice", "The training is the path.", "Japanese concept", "Budō"),
  JP("精進", "Shōjin", "devoted effort", "Steady effort, day after day, is the whole secret.", "Japanese concept", "Zen"),
  JP("守破離", "Shuhari", "keep, break, leave", "Follow the program, master it, then make it your own.", "Japanese concept", "Budō"),
  JP("改善", "Kaizen", "change for the better", "Half a kilo, one more rep, one better day.", "Japanese concept", ""),
  JP("頑張る", "Ganbaru", "to hold firm", "Keep going, with everything you have.", "Japanese word", ""),
  JP("根性", "Konjō", "true grit", "Grit is built one hard set at a time.", "Japanese word", ""),
  JP("気合", "Kiai", "gathered spirit", "Bring your full spirit to the heavy set.", "Japanese concept", "Budō"),
  JP("一所懸命", "Isshō kenmei", "with all you have, in one place", "Give this one thing everything you have.", "Japanese phrase", ""),
  JP("一期一会", "Ichigo ichie", "one time, one meeting", "This session will never come again. Make it count.", "Japanese phrase", "Tea ceremony"),
  JP("有言実行", "Yūgen jikkō", "say it, then do it", "Say what you will do, then do it.", "Japanese phrase", ""),
  JP("文武両道", "Bunbu ryōdō", "the pen and the sword together", "Train the body and the mind side by side.", "Japanese concept", "Budō"),
  JP("一日一歩", "Ichinichi ippo", "one step a day", "One step forward, every day.", "Japanese phrase", ""),
  JP("努力", "Doryoku", "effort", "Effort, repeated, becomes strength.", "Japanese word", ""),
  JP("忍耐", "Nintai", "perseverance", "The hard sets are where the change happens.", "Japanese word", ""),
  JP("稽古", "Keiko", "practice", "Show up and practise. That is the whole art.", "Japanese concept", "Budō"),
  JP("集中", "Shūchū", "concentration", "One set, one focus.", "Japanese word", ""),
  JP("覚悟", "Kakugo", "resolve", "Decide before you start, and the doubt is gone.", "Japanese concept", "Budō"),
  JP("自制", "Jisei", "self-control", "Choose what you want most over what you want now.", "Japanese word", ""),
  JP("克服", "Kokufuku", "overcoming", "What was hard last month is today's warm-up.", "Japanese word", ""),
  JP("継続", "Keizoku", "continuing", "Consistency is strength.", "Japanese word", ""),
  JP("前進", "Zenshin", "moving forward", "Forward, even if only a little.", "Japanese word", ""),
  JP("不屈", "Fukutsu", "unbending", "Bend if you must, but never break.", "Japanese word", ""),
  JP("心技体", "Shin-gi-tai", "mind, technique, body", "Mind, technique and body, trained as one.", "Japanese concept", "Budō"),
  JP("己に勝つ", "Onore ni katsu", "win over yourself", "Today, beat the person you were yesterday.", "Miyamoto Musashi", "after The Book of Five Rings"),
  JP("悔いなし", "Kui nashi", "no regrets", "Do not regret what you have done.", "Miyamoto Musashi", "after the Dokkōdō"),
  JP("謙虚", "Kenkyo", "humility", "Think lightly of yourself and deeply of the world.", "Miyamoto Musashi", "after the Dokkōdō"),
  JP("無駄なし", "Muda nashi", "no waste", "Do nothing that is of no use.", "Miyamoto Musashi", "after The Book of Five Rings"),
  JP("細心", "Saishin", "close attention", "Pay attention even to the smallest things.", "Miyamoto Musashi", "after The Book of Five Rings"),
  JP("七転八起", "Shichiten hakki", "fall seven times, rise eight", "A missed day is only a fall. Rise again.", "Japanese proverb", ""),
  JP("辛抱", "Shinbō", "patient endurance", "Even a cold stone warms if you sit on it long enough. Patience pays.", "Japanese word", ""),
  JP("積小為大", "Sekishō idai", "small things make big things", "Small sessions, stacked up, become something big.", "Ninomiya Sontoku", ""),
  JP("順応", "Junnō", "adapting", "Do not set yourself against the way of the world.", "Miyamoto Musashi", "after the Dokkōdō"),
  JP("節制", "Sessei", "moderation", "Do not plan your days around pleasure.", "Miyamoto Musashi", "after the Dokkōdō"),
  JP("公平", "Kōhei", "impartiality", "In all things, show no favouritism.", "Miyamoto Musashi", "after the Dokkōdō"),
  JP("無欲", "Muyoku", "free of greed", "Be free of greed all your life.", "Miyamoto Musashi", "after the Dokkōdō"),
  JP("妬まず", "Netamazu", "without envy", "Never envy another, in good times or bad.", "Miyamoto Musashi", "after the Dokkōdō"),
  JP("不平なし", "Fuhei nashi", "no complaint", "Hold no resentment or complaint, toward yourself or others.", "Miyamoto Musashi", "after the Dokkōdō"),
  JP("偏らず", "Katayorazu", "without leaning", "Hold no fixed likes; take each thing as it comes.", "Miyamoto Musashi", "after the Dokkōdō"),
  JP("無執", "Mushū", "without clinging", "Want nothing more from where you live.", "Miyamoto Musashi", "after the Dokkōdō"),
  JP("迷わず", "Mayowazu", "without superstition", "Do not bind yourself with superstition.", "Miyamoto Musashi", "after the Dokkōdō"),
  JP("清貧", "Seihin", "honest simplicity", "Do not cling to wealth or land for your later years.", "Miyamoto Musashi", "after the Dokkōdō"),
  JP("道", "Michi", "the Way", "Never stray from the Way.", "Miyamoto Musashi", "after the Dokkōdō"),
];

// A fixed shuffle so authors are mixed, then one a day in that order: no repeats until the list goes round
function shuffled(n: number, seed: number): number[] {
  const idx = Array.from({ length: n }, (_, i) => i);
  let s = seed;
  for (let i = idx.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const j = s % (i + 1);
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx;
}
const ORDER = shuffled(QUOTES.length, 20261211);
const JP_ORDER = shuffled(JAPANESE.length, 20261223);
/** "Musashi · after The Book of Five Rings", or just "Japanese proverb" when there's no source to name. */
export const quoteCredit = (q: Quote) => (q.src ? `${q.by} · ${q.src}` : q.by);
const pick = (list: Quote[], order: number[], n: number) => list[order[((n % order.length) + order.length) % order.length]];

/** A stable coin flip per day (looks random, no pattern), so "both" mixes the two lists unpredictably. */
function coin(n: number): boolean {
  let h = (n ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) & 1) === 1;
}

export function quoteFor(day: string = todayYmd(), style: QuoteStyle = "stoic"): Quote {
  const [y, m, d] = day.split("-").map(Number);
  const n = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  const jp = style === "japanese" || (style === "both" && coin(n));
  return jp ? pick(JAPANESE, JP_ORDER, n) : pick(QUOTES, ORDER, n);
}

// The morning splash: the first open after 7am each day, on the phone. Remembered on this device.
const KEY = "rlntls.splash";
export const SPLASH_HOUR = 7;
export function splashDue(now = new Date()): boolean {
  if (now.getHours() < SPLASH_HOUR) return false;
  try { return localStorage.getItem(KEY) !== todayYmd(); } catch { return false; }
}
export function splashSeen(): void { try { localStorage.setItem(KEY, todayYmd()); } catch { /* storage off: it just shows again */ } }

const REPLAY = "rlntls:splash-replay";
const STYLE_KEY = "rlntls:quote-style";
/** The quote choice, remembered on this device so the morning screen opens with the right quote before
 *  settings arrive from the server (no flash of the other list). Null on a device that hasn't loaded settings yet. */
export function cachedQuoteStyle(): QuoteStyle | null {
  try { const v = localStorage.getItem(STYLE_KEY); return v === "stoic" || v === "japanese" || v === "both" ? v : null; } catch { return null; }
}
export function rememberQuoteStyle(s: QuoteStyle): void { try { localStorage.setItem(STYLE_KEY, s); } catch { /* falls back to waiting for settings */ } }
/** Show today's morning screen again. */
export function replaySplash(): void { window.dispatchEvent(new Event(REPLAY)); }

/** True while the splash should show; re-checks when the app comes back to the front (it may stay open overnight). */
export function useSplash(enabled: boolean): [boolean, () => void] {
  const [due, setDue] = useState(() => enabled && splashDue());
  // Settings > Daily quote can bring the screen back at any time (phone or website)
  useEffect(() => {
    const show = () => setDue(true);
    window.addEventListener(REPLAY, show);
    return () => window.removeEventListener(REPLAY, show);
  }, []);
  useEffect(() => {
    if (!enabled) { setDue(false); return; }
    const check = () => { if (document.visibilityState === "visible" && splashDue()) setDue(true); };
    check();
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => { document.removeEventListener("visibilitychange", check); window.removeEventListener("focus", check); };
  }, [enabled]);
  return [due, () => { splashSeen(); setDue(false); }];
}
