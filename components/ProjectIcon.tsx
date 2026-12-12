import ThumbImage from "./ThumbImage";
import { library } from "@/lib/projects";
import BoxSeam from "./Icons/TablerBoxSeam";
import Album from "./Icons/TablerAlbum";
import LivePhoto from "./Icons/TablerLivePhoto";
import BuildingBroadcastTower from "./Icons/TablerBuildingBroadcastTower";
import BrandGithub from "./Icons/TablerBrandGithub";
import DeviceMobile from "./Icons/TablerDeviceMobile";
import Brain from "./Icons/TablerBrain";
import ShieldStar from "./Icons/TablerShieldStar";
import Gift from "./Icons/TablerGift";
import MapPin from "./Icons/TablerMapPin";
import Article from "./Icons/TablerArticle";
import Cards from "./Icons/TablerCards";
import Files from "./Icons/TablerFiles";
import MailFast from "./Icons/TablerMailFast";
import Printer from "./Icons/TablerPrinter";
import LayoutDashboard from "./Icons/TablerLayoutDashboard";
const icons = {
  BoxSeam,
  Album,
  LivePhoto,
  BuildingBroadcastTower,
  BrandGithub,
  DeviceMobile,
  Brain,
  ShieldStar,
  Gift,
  MapPin,
  Article,
  Cards,
  Files,
  MailFast,
  Printer,
  LayoutDashboard,
};
export function ProjectIcon({ icon, thumbhash }: { icon: string; thumbhash?: string | null }) {
  const Icon = library.find((key) => key === icon);
  if (Icon) {
    const Glyph = icons[Icon];
    return <Glyph aria-hidden="true" className="h-full w-full p-[10%]" />;
  }
  return (
    <ThumbImage
      thumbhash={thumbhash}
      src={icon}
      alt=""
      width={56}
      height={56}
      unoptimized
      style={{ objectFit: "contain" }}
      className="h-full w-full"
    />
  );
}
