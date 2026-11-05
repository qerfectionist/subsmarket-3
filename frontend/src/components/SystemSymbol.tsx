import { Icon, type IconProps } from "@iconify/react";
import addBold from "@iconify-icons/solar/add-bold";
import minusBold from "@iconify-icons/solar/minus-bold";
import altArrowLeftLinear from "@iconify-icons/solar/alt-arrow-left-linear";
import altArrowRightLinear from "@iconify-icons/solar/alt-arrow-right-linear";
import altArrowUpLinear from "@iconify-icons/solar/alt-arrow-up-linear";
import arrowLeftLinear from "@iconify-icons/solar/arrow-left-linear";
import bellRingBold from "@iconify-icons/solar/bell-ring-bold";
import bookBold from "@iconify-icons/solar/book-bold";
import calendarBold from "@iconify-icons/solar/calendar-bold";
import checkCircleBold from "@iconify-icons/solar/check-circle-bold";
import checklistBold from "@iconify-icons/solar/checklist-bold";
import chatRoundLineBold from "@iconify-icons/solar/chat-round-line-bold";
import clipboardListBold from "@iconify-icons/solar/clipboard-list-bold";
import copyLinear from "@iconify-icons/solar/copy-linear";
import cloudBold from "@iconify-icons/solar/cloud-bold";
import closeBold from "@iconify-icons/solar/close-bold";
import closeCircleBold from "@iconify-icons/solar/close-circle-bold";
import crownBold from "@iconify-icons/solar/crown-bold";
import dangerCircleBold from "@iconify-icons/solar/danger-circle-bold";
import filterBold from "@iconify-icons/solar/filter-bold";
import globalBold from "@iconify-icons/solar/global-bold";
import iPhoneBold from "@iconify-icons/solar/i-phone-bold";
import infoCircleBold from "@iconify-icons/solar/info-circle-bold";
import keyBold from "@iconify-icons/solar/key-bold";
import magnifierBold from "@iconify-icons/solar/magnifier-bold";
import musicNoteBold from "@iconify-icons/solar/music-note-bold";
import pauseCircleBold from "@iconify-icons/solar/pause-circle-bold";
import penBold from "@iconify-icons/solar/pen-bold";
import plainBold from "@iconify-icons/solar/plain-bold";
import playCircleBold from "@iconify-icons/solar/play-circle-bold";
import radioBold from "@iconify-icons/solar/radio-bold";
import refreshBold from "@iconify-icons/solar/refresh-bold";
import roundSortVerticalBold from "@iconify-icons/solar/round-sort-vertical-bold";
import shieldCheckBold from "@iconify-icons/solar/shield-check-bold";
import sortBold from "@iconify-icons/solar/sort-bold";
import tuning2Bold from "@iconify-icons/solar/tuning-2-bold";
import userCircleBold from "@iconify-icons/solar/user-circle-bold";
import userPlusBold from "@iconify-icons/solar/user-plus-bold";
import usersGroupTwoRoundedBold from "@iconify-icons/solar/users-group-two-rounded-bold";
import widget2Bold from "@iconify-icons/solar/widget-2-bold";
import clockCircleBold from "@iconify-icons/solar/clock-circle-bold";
import crownMinimalisticBold from "@iconify-icons/solar/crown-minimalistic-bold";
import shieldUserBold from "@iconify-icons/solar/shield-user-bold";
import verifiedCheckBold from "@iconify-icons/solar/verified-check-bold";
import archiveBold from "@iconify-icons/solar/archive-bold";
import menuDotsBold from "@iconify-icons/solar/menu-dots-bold";
import trashBinBold from "@iconify-icons/solar/trash-bin-minimalistic-bold";
import starsBold from "@iconify-icons/solar/stars-bold";

const SYSTEM_SYMBOLS = {
  archive: archiveBold,
  archivebox: archiveBold,
  "antenna.radiowaves.left.and.right": radioBold,
  "arrow.clockwise": refreshBold,
  "arrow.left": arrowLeftLinear,
  bell: bellRingBold,
  "bell.badge": bellRingBold,
  book: bookBold,
  calendar: calendarBold,
  checkmark: checkCircleBold,
  "checkmark.circle": checkCircleBold,
  "checkmark.shield": shieldCheckBold,
  checklist: checklistBold,
  "clipboard.list": clipboardListBold,
  copy: copyLinear,
  "doc.on.doc": copyLinear,
  ellipsis: menuDotsBold,
  trash: trashBinBold,
  "chevron.backward": altArrowLeftLinear,
  "chevron.forward": altArrowRightLinear,
  "chevron.up": altArrowUpLinear,
  clock: clockCircleBold,
  cloud: cloudBold,
  crown: crownBold,
  "crown.minimalistic": crownMinimalisticBold,
  "shield.user": shieldUserBold,
  "verified.check": verifiedCheckBold,
  "exclamationmark.circle": dangerCircleBold,
  globe: globalBold,
  "info.circle": infoCircleBold,
  iphone: iPhoneBold,
  key: keyBold,
  "line.3.horizontal.decrease.circle": filterBold,
  "line.3.horizontal.decrease": filterBold,
  magnifyingglass: magnifierBold,
  message: chatRoundLineBold,
  "music.note": musicNoteBold,
  paperplane: plainBold,
  "pause.circle": pauseCircleBold,
  "person.2": usersGroupTwoRoundedBold,
  "person.2.badge.plus": userPlusBold,
  "person.crop.circle": userCircleBold,
  "person.crop.circle.fill": userCircleBold,
  pencil: penBold,
  "play.rectangle": playCircleBold,
  plus: addBold,
  minus: minusBold,
  sparkles: starsBold,
  "square.grid.2x2": widget2Bold,
  "square.grid.2x2.fill": widget2Bold,
  "round-sort-vertical": roundSortVerticalBold,
  sort: sortBold,
  tuning: tuning2Bold,
  xmark: closeBold,
  "xmark.circle": closeCircleBold
} as const;

export type SystemSymbolName = keyof typeof SYSTEM_SYMBOLS;

type SystemSymbolSize = "xs" | "sm" | "md" | "lg" | "xl" | number;

const SYSTEM_SYMBOL_SIZES = {
  xs: 16,
  sm: 20,
  md: 22,
  lg: 24,
  xl: 32
} as const;

type SystemSymbolProps = Omit<IconProps, "icon" | "width" | "height"> & {
  name: SystemSymbolName;
  size?: SystemSymbolSize;
};

export function SystemSymbol({ name, className, size = "lg", ...props }: SystemSymbolProps) {
  const resolvedSize = typeof size === "number" ? size : SYSTEM_SYMBOL_SIZES[size];

  return (
    <Icon
      {...props}
      icon={SYSTEM_SYMBOLS[name]}
      width={resolvedSize}
      height={resolvedSize}
      aria-hidden="true"
      className={["sm-system-symbol", className ?? ""].filter(Boolean).join(" ")}
    />
  );
}
