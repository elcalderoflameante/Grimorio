export default function RestaurantFooter() {
  return (
    <footer className="caldero-footer">
      <a href="/"><img src="/restaurant/logo.png" alt="El Caldero Flameante, volver al inicio" width="130" height="91" loading="lazy" /></a>
      <p>Hay lugares. Y hay experiencias.<br /><span>© {new Date().getFullYear()} El Caldero Flameante</span></p>
    </footer>
  );
}
