"use client";

import type { IconType } from "react-icons";
import {
  RiAddLine,
  RiArrowRightLine,
  RiArrowRightSLine,
  RiArticleLine,
  RiAwardLine,
  RiBankCardLine,
  RiCameraLine,
  RiChatSmile2Line,
  RiCheckboxCircleFill,
  RiEditLine,
  RiEyeLine,
  RiFlashlightLine,
  RiHomeLine,
  RiImageLine,
  RiMessage2Line,
  RiOrderPlayLine,
  RiPaletteLine,
  RiRefreshLine,
  RiSparkling2Line,
  RiSparklingFill,
  RiStackLine,
  RiTimeLine,
  RiUserLine,
  RiVideoLine,
  RiVipCrownLine,
} from "react-icons/ri";

const iconComponents: Record<string, IconType> = {
  RiAddLine,
  RiArrowRightLine,
  RiArrowRightSLine,
  RiArticleLine,
  RiAwardLine,
  RiBankCardLine,
  RiCameraLine,
  RiChatSmile2Line,
  RiCheckboxCircleFill,
  RiEditLine,
  RiEyeLine,
  RiFlashlightLine,
  RiHomeLine,
  RiImageLine,
  RiMessage2Line,
  RiOrderPlayLine,
  RiPaletteLine,
  RiRefreshLine,
  RiSparkling2Line,
  RiSparklingFill,
  RiStackLine,
  RiTimeLine,
  RiUserLine,
  RiVideoLine,
  RiVipCrownLine,
};

export default function Icon({
  name,
  className,
  onClick,
}: {
  name: string;
  className?: string;
  onClick?: () => void;
}) {
  const IconComponent = iconComponents[name];

  // Return null if no icon is found
  if (!IconComponent) return null;

  // Render the icon component instead of returning it directly
  return (
    <IconComponent
      className={className}
      onClick={onClick}
      style={{ cursor: onClick ? "pointer" : "default" }}
    />
  );
}
