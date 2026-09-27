import './Footer.scss'

function Footer() {
  return (
    <footer className="footer">
      <p>© {new Date().getFullYear()} Tuna Saygili</p>
      <a href="#home" className="footer__top">
        Retour en haut
      </a>
    </footer>
  )
}

export default Footer
