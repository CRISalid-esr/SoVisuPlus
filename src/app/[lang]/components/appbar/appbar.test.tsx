import { render, screen, fireEvent } from '@testing-library/react'
import '@testing-library/jest-dom'
import Appbar from './Appbar'
import { ThemeProvider, ThemeMode } from '../../context/ThemeContext'
import { institutionalConfig } from '@/configs/index'

jest.mock('next/image', () => {
  const MockImage = ({
    src,
    alt,
    width,
    height,
    style,
  }: {
    src: string
    alt: string
    width: number
    height: number
    style?: React.CSSProperties
  }) => {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={alt} style={{ ...style, width, height }} />
  }

  MockImage.displayName = 'NextImageMock' // ✅ Set display name to prevent ESLint warning

  return MockImage
})

describe('Appbar Component', () => {
  const handleToggleDrawerMock = jest.fn()

  beforeEach(() => {
    // Mock localStorage
    Storage.prototype.getItem = jest.fn((key) => {
      if (key === 'theme-mode') return ThemeMode.light
      return null
    })
    Storage.prototype.setItem = jest.fn()

    // Mock matchMedia
    window.matchMedia = jest.fn().mockImplementation((query) => ({
      matches: query === '(prefers-color-scheme: dark)' ? false : true,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    }))
  })

  const renderComponent = () =>
    render(
      <ThemeProvider>
        <Appbar handleToggleDrawer={handleToggleDrawerMock} />
      </ThemeProvider>,
    )

  afterEach(() => {
    jest.clearAllMocks()
  })

  test('renders without crashing', () => {
    renderComponent()
    expect(screen.getByAltText('Crisalid logo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /menu/i })).toBeInTheDocument()
  })

  test('calls handleToggleDrawer when menu button is clicked', () => {
    renderComponent()
    const menuButton = screen.getByRole('button', { name: /menu/i })
    fireEvent.click(menuButton)
    expect(handleToggleDrawerMock).toHaveBeenCalledTimes(1)
  })

  test('displays the correct logo for light theme', () => {
    renderComponent()
    const logo = screen.getByAltText('Crisalid logo')
    expect(logo).toHaveAttribute(
      'src',
      institutionalConfig.logos.lightSideBarLogo,
    )
  })

  test('displays the correct logo for dark theme', () => {
    Storage.prototype.getItem = jest.fn((key) => {
      if (key === 'theme-mode') return ThemeMode.dark
      return null
    })
    renderComponent()
    const logo = screen.getByAltText('Crisalid logo')
    expect(logo).toHaveAttribute(
      'src',
      institutionalConfig.logos.darkSideBarLogo,
    )
  })
})
