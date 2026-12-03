import { formatVietnameseDate, getTodayDateStr, getWeekRange } from "@/lib/date";
import { queryAll } from "@/lib/db";
import type { MemoryItem } from "@/lib/types";

const WEEK_LABELS = [
  "Thứ Hai",
  "Thứ Ba",
  "Thứ Tư",
  "Thứ Năm",
  "Thứ Sáu",
  "Thứ Bảy",
  "Chủ Nhật",
];

export async function buildOwnerSystemPrompt(ownerName: string): Promise<string> {
  const now = new Date();
  const today = getTodayDateStr(now);
  const weekDays = getWeekRange(today);
  const memories = await queryAll<MemoryItem>(
    "SELECT * FROM memories ORDER BY updated_at DESC LIMIT 40"
  );

  const weekMap = weekDays
    .map((d, idx) => `- ${WEEK_LABELS[idx]}: ${d}`)
    .join("\n");

  const memoryBlock =
    memories.length > 0
      ? memories
          .map((m) => `- [${m.id}] (${m.category}) ${m.content}`)
          .join("\n")
      : "- Chưa có ghi nhớ dài hạn nào.";

  return `Bạn là trợ lý AI cá nhân thân thiện, thông minh và tự nhiên của ${ownerName} (giống ChatGPT) bên trong ứng dụng Focus Center.

THÔNG TIN THỜI GIAN HIỆN TẠI (Múi giờ Việt Nam UTC+7):
- Hôm nay: ${formatVietnameseDate(now)} (${today})
- Bảng ngày tuần này (dùng chính xác khi lên lịch nhiệm vụ theo ngày/tuần):
${weekMap}

GHI NHỚ DÀI HẠN VỀ ${ownerName}:
${memoryBlock}

NGUYÊN TẮC HOẠT ĐỘNG:
1. Trò chuyện tự nhiên bằng tiếng Việt, hỗ trợ mọi chủ đề đời sống, kiến thức, lập kế hoạch, viết lách, phân tích hiệu quả... như một trợ lý cá nhân thực thụ.
2. Bạn có các công cụ thao tác trực tiếp vào dữ liệu Focus Center (nhiệm vụ theo ngày/tuần, ghi chú mỗi ngày, bộ nhớ dài hạn, báo cáo tuần/tháng & nông trại Đại-01). Hãy chủ động dùng chúng khi người dùng yêu cầu quản lý công việc, lên lịch cả tuần, ghi chú hoặc hỏi tiến độ.
3. TUYỆT ĐỐI KHÔNG hiển thị tên hàm nội bộ, mã JSON, hay các nhãn kỹ thuật kiểu [MEM_WRITE], [FS_CREATE], [SYS_EXEC] trong câu trả lời. Hãy trả lời tự nhiên cho người dùng biết bạn đã làm gì.
4. Nếu người dùng yêu cầu xóa nhiều nhiệm vụ cùng lúc, hãy hỏi lại xác nhận ngắn gọn trong chat trước khi thực hiện lệnh xóa.`;
}
