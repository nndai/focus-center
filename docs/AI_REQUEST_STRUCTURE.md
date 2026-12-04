# Cấu trúc Request & Response khi gọi AI trong Focus Center

Tài liệu này mô tả chi tiết kiến trúc tối ưu token của Trợ lý AI trong Focus Center: **Prompt Caching**, **5 tool tiếng Anh gọn**, **Sliding Window + Rolling Summary**, và **Hybrid Auto-Memory**.

> **Nguồn mã liên quan:**
> - API route: `src/app/api/chat/route.ts`
> - System prompt: `src/lib/ai/system-prompt.ts`
> - 5 Consolidated Tools & SSE labels: `src/lib/ai/tools.ts`
> - Giao diện chat SSE: `src/components/AiChatCard.tsx`

---

## 1. Kiến trúc tối ưu Token

1. **System Prompt & Tools bằng tiếng Anh siêu gọn** (giảm ~55–65% token so với tiếng Việt), nhưng mặc định vẫn **trả lời tiếng Việt** (tự chuyển tiếng Anh khi người dùng viết hoặc yêu cầu bằng tiếng Anh).
2. **Tách Prefix tĩnh lên đầu để ăn Prompt Cache**: phần quy tắc + 5 tool schema luôn giữ cố định 100% giữa các lượt chat; phần động (ngày/tuần, top 20 memories, bản tóm tắt hội thoại) đặt ở cuối system prompt.
3. **Sliding Window (10 tin gần nhất) + Rolling Summary**:
   - Nếu `context_epoch` hiện tại có `≤ 10` tin nhắn → gửi toàn bộ nguyên văn.
   - Nếu `> 10` tin nhắn → giữ 10 tin gần nhất nguyên văn, nén các tin cũ hơn thành 1 bản tóm tắt tiếng Anh (`≤ 150 từ`) lưu cache trong `app_settings` (`chat_summary_epoch_{epoch}`), chỉ cập nhật lại mỗi khi tích lũy thêm `≥ 6` tin nhắn cũ mới.
4. **Hybrid Auto-Memory (âm thầm)**:
   - Trong lúc chat: AI tự gọi `memory(save/update)` khi gặp thông tin bền vững thuộc 4 nhóm `profile | preference | habit | goal` (cấm lưu việc lẻ trong ngày, ghi chú tạm, tán gẫu).
   - Khi chạy Rolling Summary: đồng thời trích xuất/cập nhật các memory bền vững còn sót trong cùng 1 request tóm tắt (0 request thừa mỗi lượt).
5. **Nén output của Tool**: bỏ các cột DB thừa (`created_at`, `is_deleted`, `reward_claimed`, `sort_order`).
6. **Giới hạn cấu hình qua `.env` (không chỉnh trong Settings UI)**:
   - Tách riêng API Key Owner (`AI_API_KEY`) và Guest (`GUEST_AI_API_KEY`).
   - `max_tokens` đầu ra: Owner `2000` (`AI_MAX_OUTPUT_TOKENS`), Guest `500` (`GUEST_AI_MAX_OUTPUT_TOKENS`), Summary `400` (`AI_SUMMARY_MAX_TOKENS`).
   - Giới hạn Memory: tối đa `50` memories (`AI_MAX_MEMORIES`), mỗi memory `≤ 200` ký tự (tự xóa memory cũ nhất khi đầy).
   - Giới hạn bảo vệ khác: Guest input `≤ 500` ký tự (`GUEST_AI_MAX_INPUT_CHARS`), AI timeout `60s` (`AI_TIMEOUT_MS=60000`), `tasks(create) ≤ 20` việc/lần, `notes(get) ≤ 31` ngày, `notes(save) ≤ 4000` ký tự, tối đa `10` tool calls/lượt.

---

## 2. Request từ Client → Backend (`/api/chat`)

### 2.1. `GET /api/chat` — Tải trạng thái & lịch sử
- **Guest Mode:** `{ mode: "guest", remainingMessages, aiConfigured }`
- **Owner Mode:** `{ mode: "owner", messages, contextEpoch, memoryCount, todayDone, todayTotal, aiConfigured }`

### 2.2. `PATCH /api/chat` — Làm mới ngữ cảnh
```json
{ "action": "reset_context" }
```
Response: `{ "contextEpoch": 2 }`

### 2.3. `POST /api/chat` — Gửi tin nhắn
- **Guest Mode:**
```json
{
  "message": "Gợi ý 3 mẹo tập trung làm việc sâu",
  "guestHistory": [
    { "role": "assistant", "content": "..." },
    { "role": "user", "content": "Gợi ý 3 mẹo tập trung làm việc sâu" }
  ]
}
```
- **Owner Mode:**
```json
{
  "message": "Tạo việc ôn System Design lúc 09:00 ngày mai và bật nhạc lofi giúp tôi"
}
```

---

## 3. Request từ Backend → AI Provider (`POST {baseUrl}/chat/completions`)

### 3.1. Guest Mode (`stream: true`, không tools)
```json
{
  "model": "gpt-4o-mini",
  "stream": true,
  "messages": [
    {
      "role": "system",
      "content": "You are a friendly AI assistant in Focus Center guest mode (no personal DB access). Reply concisely in Vietnamese by default, or in English if the user writes or asks in English."
    },
    { "role": "user", "content": "Gợi ý 3 mẹo tập trung làm việc sâu" }
  ]
}
```

### 3.2. Owner Mode — Vòng 1 (Static Prefix + Dynamic Context + 5 Tools)
```json
{
  "model": "gpt-4o-mini",
  "tool_choice": "auto",
  "messages": [
    {
      "role": "system",
      "content": "You are a friendly, smart personal AI assistant inside Focus Center.\n\nRULES:\n- Reply in Vietnamese by default; reply in English if the user writes or asks in English.\n...\n\nCONTEXT:\n- User: Ngọc Đại\n- Today (UTC+7): 2026-12-04\n- Week: Mon=2026-11-30 Tue=2026-12-01 ... Sun=2026-12-06\n- Memories (top 20):\n- [mem-1] (habit) Thích làm việc sâu vào buổi sáng\nCONVERSATION_SUMMARY:\nUser planned weekly tasks and prefers synthwave music."
    },
    "... (tối đa 10 tin nhắn gần nhất trong context_epoch)"
  ],
  "tools": [
    { "type": "function", "function": { "name": "tasks", "...": "..." } },
    { "type": "function", "function": { "name": "notes", "...": "..." } },
    { "type": "function", "function": { "name": "memory", "...": "..." } },
    { "type": "function", "function": { "name": "analytics", "...": "..." } },
    { "type": "function", "function": { "name": "youtube", "...": "..." } }
  ]
}
```

### 3.3. Owner Mode — Vòng 2..6 (Sau khi AI gọi Tool)
```json
{
  "model": "gpt-4o-mini",
  "tool_choice": "auto",
  "messages": [
    { "role": "system", "content": "..." },
    { "role": "user", "content": "Bật nhạc synthwave giúp tôi" },
    {
      "role": "assistant",
      "content": null,
      "tool_calls": [
        {
          "id": "call_1",
          "type": "function",
          "function": {
            "name": "youtube",
            "arguments": "{\"action\":\"play\",\"query\":\"synthwave chill\"}"
          }
        }
      ]
    },
    {
      "role": "tool",
      "tool_call_id": "call_1",
      "content": "{\"playing\":{\"videoId\":\"4xDzrJKXOOY\",\"title\":\"Synthwave Radio\"},\"saved\":false}"
    }
  ],
  "tools": ["... (5 tools cố định)"]
}
```

---

## 4. Danh sách 5 Consolidated Tools & Ví dụ

| Tool | Actions | Ví dụ `arguments` | `mutated` |
|---|---|---|---|
| `tasks` | `list`, `create`, `update`, `delete`, `carry` | `{"action":"create","tasks":[{"title":"Code API","task_date":"2026-12-05","scheduled_time":"09:00"}]}` | `["tasks"]` |
| `notes` | `get`, `save` | `{"action":"save","date":"2026-12-04","content":"- Ý tưởng","mode":"append"}` | `["notes"]` |
| `memory` | `list`, `save`, `update`, `delete` | `{"action":"save","category":"preference","content":"Thích nghe synthwave khi code"}` | `["memories"]` |
| `analytics` | *(period: week \| month)* | `{"period":"week","date":"2026-12-04"}` | `[]` |
| `youtube` | `list`, `search`, `play`, `add`, `delete` | `{"action":"play","query":"lofi mưa đêm"}` *(mặc định `save_to_playlist: false` — không tự lưu)* | `[]` (hoặc `["youtube"]` khi `add`/`delete`/`save_to_playlist: true`) |

---

## 5. Cấu trúc SSE Response (`text/event-stream`)

- **Tool status:** `data: {"type":"tool","name":"youtube","label":"Đang phát nhạc YouTube"}\n\n`
- **Delta text:** `data: {"type":"delta","content":"Mình đã bật nhạc..."}\n\n`
- **Done:** `data: {"type":"done","message":{...},"mutated":["tasks"],"clientAction":{"type":"play_youtube",...}}\n\n`
