import React from 'react'
/* router */
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { ParallaxProvider } from 'react-scroll-parallax'
import Main from './components/Main'
import Header from './components/Header'
import Footer from './components/Footer'
import { ModeProvider } from './components/ModeContext'

function App() {
  return (
    <React.Fragment>
      <ModeProvider>
        <BrowserRouter basename="/tunsay-portfolio" future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Header />
          <ParallaxProvider>
            <Routes>
              <Route path="/" element={<Main />} />
            </Routes>
          </ParallaxProvider>
          <Footer />
        </BrowserRouter>
      </ModeProvider>
    </React.Fragment>
  )
}

export default App
