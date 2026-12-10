import PhotoboothApp from "@/components/PhotoboothApp";
import Feedback from "@/components/Feedback";

export default function Home() {
  return (
    <>
      <PhotoboothApp />
      <Feedback />

      <footer className="site-credit">
        made with love, Ishika ♡
      </footer>
    </>
  );
}