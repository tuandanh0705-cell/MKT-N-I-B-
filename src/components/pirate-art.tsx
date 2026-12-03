import Image from "next/image";
import type { DepartmentScope } from "@/generated/prisma/client";
import type { PirateCharacterId } from "@/lib/pirate-3d-builder";

/** Chiếc mũ rơm 3D Clay làm biểu tượng chính của Băng Mũ Rơm */
export function StrawHatLogo({ className = "w-9 h-9" }: { className?: string }) {
  return (
    <Image
      src="/images/onepiece-clay/straw-hat.png"
      alt="Mũ Rơm Băng Mũ Rơm"
      width={128}
      height={128}
      className={`${className} object-contain drop-shadow-sm select-none`}
    />
  );
}

/** Ốc sên truyền tin Den Den Mushi 3D Clay dùng cho thông báo & cảnh báo */
export function DenDenMushiIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <Image
      src="/images/onepiece-clay/den-den-mushi.png"
      alt="Den Den Mushi"
      width={96}
      height={96}
      className={`${className} object-contain drop-shadow-sm select-none`}
    />
  );
}

/** Tàu Thousand Sunny 3D Clay (hiển thị ở Hero Banner & màn Login) */
export function SunnyShipIllustration({ className = "w-28 h-28" }: { className?: string }) {
  return (
    <Image
      src="/images/onepiece-clay/sunny-ship.png"
      alt="Tàu Thousand Sunny 3D"
      width={256}
      height={256}
      className={`${className} object-contain drop-shadow-clay select-none`}
    />
  );
}

/** Rương Kho Báu Berry 3D Clay (hiển thị ở Ngân sách, Luyện tập & Mốc hoàn thành) */
export function TreasureChest3DIcon({ className = "w-10 h-10" }: { className?: string }) {
  return (
    <Image
      src="/images/onepiece-clay/treasure-chest.png"
      alt="Rương Kho Báu Berry"
      width={128}
      height={128}
      className={`${className} object-contain drop-shadow-sm select-none`}
    />
  );
}

/** La Bàn Log Pose 3D Clay (hiển thị ở Hải Đồ Dự Án & Boong Thuyền Trưởng) */
export function LogPose3DIcon({ className = "w-9 h-9" }: { className?: string }) {
  return (
    <Image
      src="/images/onepiece-clay/log-pose.png"
      alt="La Bàn Log Pose"
      width={128}
      height={128}
      className={`${className} object-contain drop-shadow-sm select-none`}
    />
  );
}

/** Nhân vật 3D One Piece tách nền đứng nổi (dùng ở Hero Banner & Medallion) */
export function Pirate3DCharacterCutout({
  name,
  scope = "CONTENT",
  pirateCharacter,
  className = "w-24 h-24",
}: {
  name?: string | null;
  scope?: DepartmentScope | string;
  pirateCharacter?: string | null;
  className?: string;
}) {
  const character = getPirateCharacter(name, scope, pirateCharacter);
  return (
    <Image
      src={character.sprite3dSrc}
      alt={`${name || character.characterName} (${character.rank})`}
      width={256}
      height={256}
      className={`${className} object-contain drop-shadow-clay select-none`}
    />
  );
}

export interface PirateCharacterProfile {
  id: PirateCharacterId;
  characterName: string;
  emoji: string;
  rank: string;
  avatarSrc: string;
  sprite3dSrc: string;
}

export const PIRATE_CHARACTER_CATALOG: PirateCharacterProfile[] = [
  {
    id: "luffy",
    characterName: "Luffy",
    emoji: "👒",
    rank: "Thuyền Trưởng Luffy",
    avatarSrc: "/avatars/luffy-huong.jpg",
    sprite3dSrc: "/avatars/3d/luffy.png",
  },
  {
    id: "zoro",
    characterName: "Zoro",
    emoji: "⚔️",
    rank: "Kiếm Sĩ Zoro",
    avatarSrc: "/avatars/zoro-lam.jpg",
    sprite3dSrc: "/avatars/3d/zoro.png",
  },
  {
    id: "nami",
    characterName: "Nami",
    emoji: "🧭",
    rank: "Hoa Tiêu Nami",
    avatarSrc: "/avatars/nami-thao.jpg",
    sprite3dSrc: "/avatars/3d/nami.png",
  },
  {
    id: "usopp",
    characterName: "Usopp",
    emoji: "🎯",
    rank: "Xạ Thủ Usopp",
    avatarSrc: "/avatars/usopp-hoang.jpg",
    sprite3dSrc: "/avatars/3d/usopp.png",
  },
  {
    id: "sanji",
    characterName: "Sanji",
    emoji: "🍳",
    rank: "Đầu Bếp Sanji",
    avatarSrc: "/avatars/sanji-canh.jpg",
    sprite3dSrc: "/avatars/3d/sanji.png",
  },
  {
    id: "chopper",
    characterName: "Chopper",
    emoji: "🩺",
    rank: "Bác Sĩ Chopper",
    avatarSrc: "/avatars/chopper-tuan2k8.jpg",
    sprite3dSrc: "/avatars/3d/chopper.png",
  },
  {
    id: "robin",
    characterName: "Robin",
    emoji: "🌸",
    rank: "Học Giả Robin",
    avatarSrc: "/avatars/robin-vy.jpg",
    sprite3dSrc: "/avatars/3d/robin.png",
  },
  {
    id: "franky",
    characterName: "Franky",
    emoji: "⚙️",
    rank: "Kỹ Sư Franky",
    avatarSrc: "/avatars/franky-tuan.jpg",
    sprite3dSrc: "/avatars/3d/franky.png",
  },
  {
    id: "brook",
    characterName: "Brook",
    emoji: "🎻",
    rank: "Nhạc Công Brook",
    avatarSrc: "/avatars/brook.jpg",
    sprite3dSrc: "/avatars/3d/brook.png",
  },
  {
    id: "jinbe",
    characterName: "Jinbe",
    emoji: "🐟",
    rank: "Lái Tàu Jinbe",
    avatarSrc: "/avatars/jinbe.jpg",
    sprite3dSrc: "/avatars/3d/jinbe.png",
  },
  {
    id: "mai",
    characterName: "Vivi",
    emoji: "🎨",
    rank: "Công Chúa Vivi",
    avatarSrc: "/avatars/vivi-mai.jpg",
    sprite3dSrc: "/avatars/3d/mai.png",
  },
  {
    id: "ace",
    characterName: "Ace",
    emoji: "🔥",
    rank: "Hỏa Quyền Ace",
    avatarSrc: "/avatars/ace.jpg",
    sprite3dSrc: "/avatars/3d/ace.png",
  },
  {
    id: "sabo",
    characterName: "Sabo",
    emoji: "🎩",
    rank: "Tham Mưu Sabo",
    avatarSrc: "/avatars/sabo.jpg",
    sprite3dSrc: "/avatars/3d/sabo.png",
  },
  {
    id: "law",
    characterName: "Law",
    emoji: "🗡️",
    rank: "Bác Sĩ Luật Law",
    avatarSrc: "/avatars/law.jpg",
    sprite3dSrc: "/avatars/3d/law.png",
  },
  {
    id: "shanks",
    characterName: "Shanks",
    emoji: "🥃",
    rank: "Tứ Hoàng Shanks",
    avatarSrc: "/avatars/shanks.jpg",
    sprite3dSrc: "/avatars/3d/shanks.png",
  },
];

const PROFILE_BY_ID = new Map<string, PirateCharacterProfile>(
  PIRATE_CHARACTER_CATALOG.map((item) => [item.id, item])
);

const CHARACTER_BY_SCOPE: Record<string, PirateCharacterProfile> = {
  LEADER: PROFILE_BY_ID.get("luffy")!,
  CONTENT_DESIGN: PROFILE_BY_ID.get("zoro")!,
  CONTENT: PROFILE_BY_ID.get("nami")!,
  CONTENT_EDIT: PROFILE_BY_ID.get("robin")!,
  WEB_ADS: PROFILE_BY_ID.get("franky")!,
  SUPPORT: PROFILE_BY_ID.get("chopper")!,
  MEDIA_VIDEO: PROFILE_BY_ID.get("usopp")!,
  MEDIA_DESIGN: PROFILE_BY_ID.get("mai")!,
};

const SANJI_PROFILE: PirateCharacterProfile = PROFILE_BY_ID.get("sanji")!;

function normalizeVi(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();
}

/** Ánh xạ mỗi thành viên team sang nhân vật 3D One Piece (ưu tiên lựa chọn lưu trong DB) */
export function getPirateCharacter(
  name?: string | null,
  scope: DepartmentScope | string = "CONTENT",
  preferredCharacterId?: string | null
): PirateCharacterProfile {
  if (preferredCharacterId) {
    const normalizedId = preferredCharacterId === "vivi" ? "mai" : preferredCharacterId;
    const explicit = PROFILE_BY_ID.get(normalizedId);
    if (explicit) return explicit;
  }

  const n = normalizeVi(name || "");

  if (n.includes("huong") || n.includes("leader")) return CHARACTER_BY_SCOPE.LEADER;
  if (n.includes("lam")) return CHARACTER_BY_SCOPE.CONTENT_DESIGN;
  if (n.includes("thao")) return CHARACTER_BY_SCOPE.CONTENT;
  if (n.includes("vy")) return CHARACTER_BY_SCOPE.CONTENT_EDIT;
  if (n.includes("canh")) return SANJI_PROFILE;
  if (n.includes("2k8")) return CHARACTER_BY_SCOPE.SUPPORT;
  if (n.includes("tuns") || n.includes("tuan")) {
    return scope === "SUPPORT"
      ? CHARACTER_BY_SCOPE.SUPPORT
      : CHARACTER_BY_SCOPE.WEB_ADS;
  }
  if (n.includes("hoang")) return CHARACTER_BY_SCOPE.MEDIA_VIDEO;
  if (n.includes("mai")) return CHARACTER_BY_SCOPE.MEDIA_DESIGN;

  return (
    CHARACTER_BY_SCOPE[scope] ?? {
      id: "luffy",
      characterName: "Thuyền viên",
      emoji: "⚓",
      rank: "Thuyền Viên Mũ Rơm",
      avatarSrc: "/avatars/luffy-huong.jpg",
      sprite3dSrc: "/avatars/3d/luffy.png",
    }
  );
}

/** Danh hiệu Băng Mũ Rơm vui nhộn theo chuyên môn / tên thành viên */
export function getPirateRankLabel(
  scope: DepartmentScope | string,
  name?: string | null,
  preferredCharacterId?: string | null
): PirateCharacterProfile {
  return getPirateCharacter(name, scope, preferredCharacterId);
}

/** Avatar nhân vật 3D Băng Hải Tặc Mũ Rơm riêng cho từng thành viên */
export function PirateAvatar({
  name,
  color,
  scope = "CONTENT",
  pirateCharacter,
  size = "md",
  showBadge = true,
  animate = true,
}: {
  name: string;
  color: string;
  scope?: DepartmentScope | string;
  pirateCharacter?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  showBadge?: boolean;
  animate?: boolean;
}) {
  const character = getPirateCharacter(name, scope, pirateCharacter);

  const sizeConfig = {
    sm: { box: "w-7 h-7", px: 56, badge: "text-[9px] -top-1 -right-1 p-0.5" },
    md: { box: "w-9 h-9", px: 72, badge: "text-[11px] -top-1.5 -right-1.5 p-0.5" },
    lg: { box: "w-12 h-12", px: 96, badge: "text-xs -top-1 -right-1 p-0.5" },
    xl: { box: "w-16 h-16", px: 128, badge: "text-sm -top-1 -right-1 px-1 py-0.5" },
  }[size];

  return (
    <div
      className={`relative inline-flex shrink-0 transition-transform duration-200 hover:scale-110 ${
        animate ? "animate-pirate-bob" : ""
      }`}
      title={`${name} • ${character.rank}`}
    >
      <div
        className={`${sizeConfig.box} rounded-full overflow-hidden border-2 border-amber-300 shadow-sm ring-1 ring-amber-900/10`}
        style={{ backgroundColor: color }}
      >
        <Image
          src={character.avatarSrc}
          alt={`${name} (${character.characterName})`}
          width={sizeConfig.px}
          height={sizeConfig.px}
          className="w-full h-full object-cover object-top"
        />
      </div>
      {showBadge && (
        <span
          className={`absolute ${sizeConfig.badge} leading-none bg-white rounded-full shadow-sm border border-amber-200`}
          aria-hidden="true"
        >
          {character.emoji}
        </span>
      )}
    </div>
  );
}
