import type { TaskStatus, TaskType } from "@/generated/prisma/client";

export const EXTERNAL_DEPARTMENT_PRESETS = [
  "Agency",
  "BD",
  "UNI",
  "MCN",
  "HR/KT",
] as const;

export const EXTERNAL_ORDER_TYPE_OPTIONS: Array<{
  value: TaskType;
  label: string;
  shortLabel: string;
  hint: string;
  isMedia: boolean;
}> = [
  {
    value: "MEDIA_IMAGE",
    label: "Thiết kế Ảnh / Banner / Standee",
    shortLabel: "Thiết kế Ảnh",
    hint: "Ảnh Facebook, Zalo, Banner Web, Poster, Standee, Backdrop sự kiện...",
    isMedia: true,
  },
  {
    value: "MEDIA_VIDEO",
    label: "Quay & Dựng Video / Clip",
    shortLabel: "Quay / Dựng Video",
    hint: "Video giới thiệu, sự kiện, recap, clip ngắn TikTok / Reels / YouTube...",
    isMedia: true,
  },
  {
    value: "CONTENT_SOCIAL",
    label: "Viết bài / Nội dung truyền thông",
    shortLabel: "Bài Content",
    hint: "Bài thông báo, bài PR, bài tuyển dụng, kịch bản giới thiệu...",
    isMedia: false,
  },
  {
    value: "OTHER",
    label: "Hỗ trợ Marketing khác",
    shortLabel: "Yêu cầu khác",
    hint: "In ấn, setup sự kiện, hỗ trợ kỹ thuật Web / Landing page...",
    isMedia: false,
  },
];

export const EXTERNAL_CHANNEL_PRESETS = [
  "Fanpage",
  "TikTok",
  "Website",
  "Zalo OA",
  "In ấn / Offline",
  "Sự kiện / Hội thảo",
  "Nội bộ công ty",
] as const;

export const EXTERNAL_PUBLIC_NOTE_PRESETS = [
  "Team MKT đã tiếp nhận yêu cầu và đang triển khai đúng tiến độ.",
  "Đơn gấp dưới 7 ngày — Team MKT đã ưu tiên sắp xếp, sẽ cập nhật bản Demo sớm nhất.",
  "Nhờ phòng ban bổ sung thêm tư liệu gốc (logo / ảnh sản phẩm / nội dung text chính) để team bắt đầu thiết kế.",
  "Thành phẩm đã hoàn tất & duyệt Final. Mời anh/chị tải file ở mục Bàn giao bên dưới.",
] as const;

export interface PublicOrderStageInfo {
  step: 1 | 2 | 3 | 4;
  label: string;
  badgeClass: string;
  description: string;
  isCompleted: boolean;
}

export function getPublicOrderStage(status: TaskStatus): PublicOrderStageInfo {
  switch (status) {
    case "DRAFT":
    case "BRIEF_REVIEW":
      return {
        step: 1,
        label: "Đã tiếp nhận — Chờ Leader duyệt Brief",
        badgeClass: "bg-orange-50 text-orange-800 border-orange-200",
        description:
          "Đơn đã vào hệ thống Team Marketing. Leader đang rà soát yêu cầu, quy cách và phân công nhân sự phụ trách.",
        isCompleted: false,
      };
    case "IN_PROGRESS":
      return {
        step: 2,
        label: "Đang sản xuất",
        badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
        description:
          "Team Marketing đã duyệt yêu cầu và đang thực hiện thiết kế / quay dựng / soạn nội dung.",
        isCompleted: false,
      };
    case "REQUESTER_REVIEW":
    case "WAITING_APPROVAL":
    case "REVISION_NEEDED":
      return {
        step: 3,
        label:
          status === "REVISION_NEEDED"
            ? "Đang hoàn thiện & chỉnh sửa QC"
            : "Đang kiểm duyệt chất lượng (QC)",
        badgeClass: "bg-violet-50 text-violet-800 border-violet-200",
        description:
          "Sản phẩm đã lên bản hoàn thiện và đang được Leader kiểm duyệt chất lượng trước khi bàn giao.",
        isCompleted: false,
      };
    case "APPROVED_FINAL":
    case "PUBLISHED":
    case "DONE":
      return {
        step: 4,
        label:
          status === "PUBLISHED"
            ? "Hoàn thành & Đã đăng tải"
            : "Hoàn thành & Sẵn sàng bàn giao",
        badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
        description:
          "Ấn phẩm đã được duyệt Final. Anh/chị có thể nhận file bàn giao bên dưới hoặc liên hệ trực tiếp Team MKT.",
        isCompleted: true,
      };
    default:
      return {
        step: 1,
        label: "Đã tiếp nhận",
        badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
        description: "Đơn đang được Team Marketing xử lý.",
        isCompleted: false,
      };
  }
}

export function buildPublicOrderTrackPath(code: string): string {
  return `/order-ngoai?code=${encodeURIComponent(code.trim())}`;
}
