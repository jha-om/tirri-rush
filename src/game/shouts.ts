import type { TrafficKind } from './ai';

export interface DelhiShoutLine {
  hindi: string;
  hinglish: string;
  speaker: string;
}

const GENERAL_SHOUTS: readonly DelhiShoutLine[] = [
  {
    hindi: 'ओए! देख के नहीं चला सकता?!',
    hinglish: 'OYE! DEKH KE NAHI CHALA SAKTA?!',
    speaker: 'DELHI DRIVER',
  },
  {
    hindi: 'अबे अंधा है क्या?! साइड देख!',
    hinglish: 'ABE ANDHA HAI KYA?! SIDE DEKH!',
    speaker: 'AUTO WALA',
  },
];

const BY_TARGET: Record<TrafficKind | 'barrier', readonly DelhiShoutLine[]> = {
  rival_tirri: [
    { hindi: 'ओए! देख के नहीं चला सकता?!', hinglish: 'OYE! DEKH KE NAHI CHALA SAKTA?!', speaker: 'RIVAL TIRRI' },
    { hindi: 'अबे साइड से निकल ना, ठोकेगा क्या?!', hinglish: 'SIDE SE NIKAL NA, THOKEGA KYA?!', speaker: 'RIVAL TIRRI' },
  ],
  auto: [
    { hindi: 'ओए! देख के नहीं चला सकता?!', hinglish: 'OYE! DEKH KE NAHI CHALA SAKTA?!', speaker: 'AUTO WALA' },
    { hindi: 'अबे मीटर तोड़ देगा क्या?! देख के चला!', hinglish: 'METER TOD DEGA KYA?! DEKH KE CHALA!', speaker: 'AUTO WALA' },
  ],
  dtc_bus: [
    { hindi: 'ओए! देख के नहीं चला सकता?! बस दिखती नहीं क्या?!', hinglish: 'DEKH KE NAHI CHALA SAKTA?! BUS DIKHTI NAHI?!', speaker: 'DTC DRIVER' },
    { hindi: 'अबे लाल बस के नीचे आएगा क्या?!', hinglish: 'LAAL BUS KE NEECHE AAYEGA KYA?!', speaker: 'DTC CONDUCTOR' },
  ],
  wrong_suv: [
    { hindi: 'ओए! देख के नहीं चला सकता?! जानता है मेरा बाप कौन है?!', hinglish: 'DEKH KE NAHI CHALA SAKTA?! JAANTA HAI MERA BAAP KAUN HAI?!', speaker: 'WHITE SUV' },
    { hindi: 'अबे गाड़ी ठोक दी! बाहर निकल तू!', hinglish: 'GAADI THOK DI! BAHAR NIKAL TU!', speaker: 'WHITE SUV' },
  ],
  delivery_scooter: [
    { hindi: 'ओए! देख के नहीं चला सकता?! ऑर्डर लेट हो जाएगा!', hinglish: 'DEKH KE NAHI CHALA SAKTA?! ORDER LATE HO JAYEGA!', speaker: 'DELIVERY RIDER' },
    { hindi: 'अरे भाई! 10 मिनट डिलीवरी है, साइड दे!', hinglish: '10 MIN DELIVERY HAI BHAI, SIDE DE!', speaker: 'DELIVERY RIDER' },
  ],
  cow: [
    { hindi: 'ओए! गाय है! देख के नहीं चला सकता?!', hinglish: 'OYE! GAI HAI! DEKH KE NAHI CHALA SAKTA?!', speaker: 'STREET PUBLIC' },
    { hindi: 'ओए गाय है भाई! आराम से चला, हॉर्न मारता!', hinglish: 'OYE GAI HAI BHAI! HORN MAARTA!', speaker: 'RAHGIR (PEDESTRIAN)' },
  ],
  dog: [
    { hindi: 'ओए! देख के चला ले भाई!', hinglish: 'OYE! DEKH KE CHALA LE BHAI!', speaker: 'STREET' },
  ],
  barrier: [
    { hindi: 'ओए! देख के नहीं चला सकता?! बैरिकेड नहीं दिख रहा?!', hinglish: 'DEKH KE NAHI CHALA SAKTA?! BARRICADE NAHI DIKHTA?!', speaker: 'METRO GUARD' },
  ],
};

let shoutCounter = 0;

export function pickDelhiShout(target: TrafficKind | 'barrier'): DelhiShoutLine {
  const pool = BY_TARGET[target] ?? GENERAL_SHOUTS;
  const idx = shoutCounter === 0 ? 0 : shoutCounter % pool.length;
  shoutCounter += 1;
  return pool[idx];
}

export function resetShoutSequence(): void {
  shoutCounter = 0;
}


let speechUnlocked = false;
let cachedVoices: SpeechSynthesisVoice[] = [];

function refreshVoices(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    cachedVoices = window.speechSynthesis.getVoices();
  } catch {
    cachedVoices = [];
  }
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshVoices();
  try {
    window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
  } catch {
    // Safari legacy fallback
  }
}

/**
 * Unlocks iPhone Safari speechSynthesis synchronously inside a user tap/click gesture.
 * Without this silent prime utterance, iOS ignores all later speechSynthesis.speak() calls!
 */
export function unlockSpeechSynthesis(): void {
  if (speechUnlocked || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    refreshVoices();
    const prime = new SpeechSynthesisUtterance(' ');
    prime.volume = 0;
    prime.rate = 10;
    prime.lang = 'hi-IN';
    synth.speak(prime);
    speechUnlocked = true;
  } catch {
    // Ignore restricted environments
  }
}

export function speakDelhiHindi(text: string, muted: boolean): boolean {
  if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false;
  }
  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'hi-IN';
    utter.rate = 1.15;
    utter.pitch = 1.04;
    utter.volume = 0.95;

    const voices = cachedVoices.length > 0 ? cachedVoices : synth.getVoices();
    const hindiVoice =
      voices.find((v) => v.lang.toLowerCase().startsWith('hi')) ??
      voices.find((v) => v.lang.toLowerCase().includes('in'));
    if (hindiVoice) {
      utter.voice = hindiVoice;
    }

    synth.speak(utter);
    return Boolean(hindiVoice);
  } catch {
    return false;
  }
}
