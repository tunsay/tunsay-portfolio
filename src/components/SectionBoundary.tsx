import { Component, ReactNode } from 'react'

/**
 * Une section qui plante (ou dont le code ne se charge pas) ne doit pas emporter tout le
 * site : on la retire et le reste de la page continue de fonctionner.
 */
class SectionBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    console.error(error)
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}

export default SectionBoundary
