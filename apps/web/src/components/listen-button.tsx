"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";

/** La voz en español que suena más cercana: Honduras o Latinoamérica antes que España. */
function spanishVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("es"));
  const rank = (v: SpeechSynthesisVoice) => {
    const lang = v.lang.toLowerCase();
    if (lang === "es-hn") return 0;
    if (lang === "es-419" || lang === "es-us" || lang === "es-mx") return 1;
    if (lang === "es-es") return 3;
    return 2;
  };
  return voices.sort((a, b) => rank(a) - rank(b) || Number(b.localService) - Number(a.localService))[0];
}

/**
 * «Escuchar»: lee el aviso en voz alta con la voz del teléfono o la computadora (no sale nada a
 * internet). Sirve a quien lee con dificultad o va manejando. Si el navegador no puede, no se muestra.
 */
export function ListenButton({
  text,
  label = "Escuchar",
  stopLabel = "Detener",
}: {
  text: string;
  label?: string;
  stopLabel?: string;
}) {
  const [supported, setSupported] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    setSupported("speechSynthesis" in window && "SpeechSynthesisUtterance" in window);
    // Si se sale de la página a medio aviso, que deje de hablar.
    return () => {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, []);

  if (!supported) return null;

  function toggle() {
    const synth = window.speechSynthesis;
    if (speaking) {
      synth.cancel();
      setSpeaking(false);
      return;
    }
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "es-HN";
    const voice = spanishVoice();
    if (voice) utterance.voice = voice;
    utterance.rate = 0.95;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    synth.speak(utterance);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={speaking}
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50"
    >
      <Icon name={speaking ? "stop" : "volume"} className="size-3.5" />
      {speaking ? stopLabel : label}
    </button>
  );
}
