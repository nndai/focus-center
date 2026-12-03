"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useFocus } from "@/components/FocusProvider";
import { addDays } from "@/lib/date";
import { loadGuestStore, saveGuestStore } from "@/lib/guest-store";

/**
 * Auto-saving daily markdown/plain note card synced with the active selected date.
 */
export function DailyNoteCard() {
  const { authMode, todayDate, noteRefreshTick } = useFocus();
  const [noteDate, setNoteDate] = useState(todayDate);
  const [content, setContent] = useState("");
  const [saveStatus, setSaveStatus] = useState<"ĐÃ LƯU" | "ĐANG LƯU..." | "LỖI">(
    "ĐÃ LƯU"
  );
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadedDateRef = useRef<string>("");

  useEffect(() => {
    let active = true;
    loadedDateRef.current = noteDate;

    if (authMode === "owner") {
      fetch(`/api/notes?date=${encodeURIComponent(noteDate)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!active || !d?.note) return;
          setContent(d.note.content ?? "");
          setSaveStatus("ĐÃ LƯU");
        })
        .catch(() => {
          if (active) setSaveStatus("LỖI");
        });
    } else {
      const store = loadGuestStore();
      setContent(store.notes[noteDate]?.content ?? "");
      setSaveStatus("ĐÃ LƯU");
    }

    return () => {
      active = false;
    };
  }, [authMode, noteDate, noteRefreshTick]);

  function handleChange(nextVal: string) {
    setContent(nextVal);
    setSaveStatus("ĐANG LƯU...");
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
          setSaveStatus(res.ok ? "ĐÃ LƯU" : "LỖI");
        } catch {
          setSaveStatus("LỖI");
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
        setSaveStatus("ĐÃ LƯU");
      }
    }, 500);
  }

  const isToday = noteDate === todayDate;
  const shortDate = noteDate.slice(5).split("-").reverse().join("/");

  return (
    <section className="rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-4 flex flex-col gap-2">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <h2 className="font-mono text-[11px] uppercase text-dark-outline">
            GHI CHÚ
          </h2>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setNoteDate(addDays(noteDate, -1))}
              aria-label="Ghi chú ngày trước"
              className="w-5 h-5 rounded bg-dark-surface-container border border-dark-outline-variant flex items-center justify-center text-dark-outline hover:text-dark-primary"
            >
              <ChevronLeft className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setNoteDate(todayDate)}
              className={`px-1.5 py-0.5 rounded font-mono text-[10px] border ${
                isToday
                  ? "bg-dark-surface-container-high border-dark-primary text-dark-primary"
                  : "bg-dark-surface-container border-dark-outline-variant text-dark-on-surface-variant"
              }`}
            >
              {isToday ? "HÔM NAY" : shortDate}
            </button>
            <button
              type="button"
              onClick={() => setNoteDate(addDays(noteDate, 1))}
              aria-label="Ghi chú ngày sau"
              className="w-5 h-5 rounded bg-dark-surface-container border border-dark-outline-variant flex items-center justify-center text-dark-outline hover:text-dark-primary"
            >
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        <span
          className={`font-mono text-[11px] ${
            saveStatus === "ĐÃ LƯU"
              ? "text-success"
              : saveStatus === "LỖI"
              ? "text-red-400"
              : "text-dark-tertiary"
          }`}
        >
          {saveStatus}
        </span>
      </header>

      <textarea
        rows={4}
        value={content}
        onChange={(e) => handleChange(e.target.value)}
        placeholder="Ghi chú nhanh cho ngày này (tự động lưu theo ngày)..."
        className="w-full h-32 resize-none rounded bg-dark-surface-container border border-dark-outline-variant p-2 text-xs leading-relaxed text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none custom-scroll"
      />
    </section>
  );
}
