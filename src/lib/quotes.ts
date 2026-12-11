// The daily quote: Stoic lines about drive and discipline, from public-domain translations, with their sources.
// Nothing about death, fear, worry or hunger. One quote a day; the whole list goes round before any repeats.
import { useEffect, useState } from "react";
import { todayYmd } from "./nutrition";

export interface Quote { text: string; by: string; src: string }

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

// A fixed shuffle so authors are mixed, then one a day in that order: no repeats until the list goes round
const ORDER = (() => {
  const idx = QUOTES.map((_, i) => i);
  let s = 20261211;
  for (let i = idx.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const j = s % (i + 1);
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx;
})();

export function quoteFor(day: string = todayYmd()): Quote {
  const [y, m, d] = day.split("-").map(Number);
  const n = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  return QUOTES[ORDER[((n % ORDER.length) + ORDER.length) % ORDER.length]];
}

// The morning splash: the first open after 7am each day, on the phone. Remembered on this device.
const KEY = "rlntls.splash";
export const SPLASH_HOUR = 7;
export function splashDue(now = new Date()): boolean {
  if (now.getHours() < SPLASH_HOUR) return false;
  try { return localStorage.getItem(KEY) !== todayYmd(); } catch { return false; }
}
export function splashSeen(): void { try { localStorage.setItem(KEY, todayYmd()); } catch { /* storage off: it just shows again */ } }

/** True while the splash should show; re-checks when the app comes back to the front (it may stay open overnight). */
export function useSplash(enabled: boolean): [boolean, () => void] {
  const [due, setDue] = useState(() => enabled && splashDue());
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
