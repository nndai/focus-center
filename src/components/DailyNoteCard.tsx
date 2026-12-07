"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useFocus } from "@/components/FocusProvider";
import { addDays } from "@/lib/date";
import { loadGuestStore, saveGuestStore } from "@/lib/guest-store";
import { useI18n } from "@/lib/i18n";

/**
 * Auto-saving daily markdown/plain note card synced with the active selected date.
 */
export function DailyNoteCard() {
  const { locale, t } = useI18n();
  const { authMode, ready, todayDate, noteRefreshTick, bootstrapDailyNote } =
    useFocus();
  const [noteDate, setNoteDate] = useState(todayDate);
  const [content, setContent] = useState("");
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "error">(
    "saved"
  );
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadedDateRef = useRef<string>("");
  const consumedBootstrapRef = useRef<typeof bootstrapDailyNote>(null);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    loadedDateRef.current = noteDate;

    if (authMode === "owner") {
      if (
        bootstrapDailyNote &&
        consumedBootstrapRef.current !== bootstrapDailyNote &&
        bootstrapDailyNote.note_date === noteDate &&
        noteRefreshTick === 0
      ) {
        consumedBootstrapRef.current = bootstrapDailyNote;
        setContent(bootstrapDailyNote.content ?? "");
        setSaveStatus("saved");
        return;
      }

      fetch(`/api/notes?date=${encodeURIComponent(noteDate)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!active || !d?.note) return;
          setContent(d.note.content ?? "");
          setSaveStatus("saved");
        })
        .catch(() => {
          if (active) setSaveStatus("error");
        });
    } else {
      const store = loadGuestStore();
      setContent(store.notes[noteDate]?.content ?? "");
      setSaveStatus("saved");
    }

    return () => {
      active = false;
    };
  }, [authMode, ready, noteDate, noteRefreshTick, bootstrapDailyNote]);

  function handleChange(nextVal: string) {
    setContent(nextVal);
    setSaveStatus("saving");
    const targetDate = noteDate;

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      if (authMode === "owner") {
        try {
          const res = await fetch("/api/notes", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ note_date: targetDate, content: nextVal }),
          });
          setSaveStatus(res.ok ? "saved" : "error");
        } catch {
          setSaveStatus("error");
        }
      } else {
        const store = loadGuestStore();
        store.notes[targetDate] = {
          id: store.notes[targetDate]?.id ?? `guest-note-${targetDate}`,
          note_date: targetDate,
          content: nextVal,
          updated_at: new Date().toISOString(),
        };
        saveGuestStore(store);
        setSaveStatus("saved");
      }
    }, 500);
  }

  const isToday = noteDate === todayDate;
  const shortDate = noteDate.slice(5).split("-").reverse().join("/");

  return (
    <section className="bento-card rounded-lg border border-dark-outline-variant p-4 flex flex-col gap-2">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <h2 className="font-mono text-[11px] uppercase text-dark-outline">
            {t.notes.title}
          </h2>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setNoteDate(addDays(noteDate, -1))}
              aria-label={t.notes.prevDayAria}
              className="w-5 h-5 rounded btn-icon flex items-center justify-center"
            >
              <ChevronLeft className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setNoteDate(todayDate)}
              className={`h-5 px-1.5 inline-flex items-center justify-center rounded font-mono text-[10px] leading-none border transition-colors ${isToday
                  ? "bg-dark-primary/15 border-dark-primary/50 text-dark-primary"
                  : "bg-dark-surface-container border-dark-outline-variant text-dark-on-surface-variant hover:border-dark-primary"
                }`}
            >
              {isToday ? t.common.today : shortDate}
            </button>
            <button
              type="button"
              onClick={() => setNoteDate(addDays(noteDate, 1))}
              aria-label={t.notes.nextDayAria}
              className="w-5 h-5 rounded btn-icon flex items-center justify-center"
            >
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        <span
          className={`font-mono text-[11px] ${saveStatus === "saved"
              ? "text-success"
              : saveStatus === "error"
                ? "text-red-600 dark:text-red-400"
                : "text-dark-tertiary"
            }`}
        >
          {t.notes[saveStatus]}
        </span>
      </header>

      <textarea
        rows={8}
        value={content}
        onChange={(e) => handleChange(e.target.value)}
        spellCheck={!/[\u00C0-\u024F\u1E00-\u1EFF]/.test(content)}
        placeholder={t.notes.placeholder}
        className="w-full h-52 resize-none rounded-md bg-dark-surface-container border border-dark-outline-variant p-2.5 text-xs leading-relaxed text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:ring-1 focus:ring-dark-primary/40 focus:outline-none transition-colors custom-scroll"
      />
    </section>
  );
}
