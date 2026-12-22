"use client";

import { startAuthentication } from "@simplewebauthn/browser";
import { useState, useTransition } from "react";
import { confirmAnswerAction, sendAnswerAction, type AnswerResult } from "@/app/actions/answers";
import type { AnswerInput } from "@/lib/answers";
import { IDEA_LEFT_EVENT } from "./pulse-store";

/** Sends an answer or a comment; when it decides something, the browser asks for the passkey in between. The page's own
 *  refresh shows the result, so `onSent` only has to tidy up. */
export function useSend(onSent: () => void) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const send = (input: AnswerInput) => {
    setError(null);
    start(async () => {
      let out: AnswerResult;
      try {
        out = await sendAnswerAction(input);
        if (out.status === "confirm") {
          const { id, options } = out;
          let response;
          try {
            response = await startAuthentication({ optionsJSON: options });
          } catch {
            setError("No se confirmó con tu passkey. No se envió nada.");
            return;
          }
          out = await confirmAnswerAction(id, response);
        }
      } catch {
        setError("Sin conexión con Light. Vuelve a intentarlo.");
        return;
      }
      if (out.status === "error") {
        setError(out.message);
        return;
      }
      window.dispatchEvent(new Event(IDEA_LEFT_EVENT));
      onSent();
    });
  };
  return { send, pending, error, clear: () => setError(null) };
}

/** What is being typed, kept in this browser until it is sent: a phone may drop the tab. */
export function readDraft(key: string): string {
  try {
    return localStorage.getItem(`light:answer:${key}`) ?? "";
  } catch {
    return "";
  }
}
export function keepDraft(key: string, text: string) {
  try {
    if (text) localStorage.setItem(`light:answer:${key}`, text);
    else localStorage.removeItem(`light:answer:${key}`);
  } catch {
    // Private mode: the draft just isn't kept.
  }
}
