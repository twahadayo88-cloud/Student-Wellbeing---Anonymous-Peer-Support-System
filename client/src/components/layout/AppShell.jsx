import PropTypes from 'prop-types';
import Navbar from './Navbar';
import Sidebar from './Sidebar';
import Footer from './Footer';

/**
 * AppShell — lightweight, presentational layout wrapper.
 *
 * Renders the existing Navbar or Sidebar, a scrollable content region with
 * uniform canvas spacing, and an optional Footer. It holds no state, makes no
 * API calls and does not touch Socket.IO wiring — it only standardises the
 * outer layout shell so pages share the same spacing and scroll behaviour.
 *
 * Props:
 *  - variant: 'sidebar' | 'navbar' | 'auto' | 'embedded' (default: 'auto')
 *      'sidebar' always renders Sidebar, 'navbar' always renders Navbar,
 *      'auto' picks Navbar when `isAdmin` is true, otherwise Sidebar.
 *      'embedded' renders content only for pages nested inside another shell.
 *  - isAdmin: boolean (used by 'auto' to mirror admin vs student chrome)
 *  - showFooter: boolean (default: true)
 *  - footerInScroll: boolean (default: true) — render Footer inside the
 *      scrollable column so it aligns with the content width
 *  - maxWidth: Tailwind max-width class for the content column
 *      (default: 'max-w-5xl')
 *  - className: extra classes for the content column
 *  - contentClassName: extra classes for the inner wrapper
 *  - children: page content
 */
export default function AppShell({
  variant = 'auto',
  isAdmin = false,
  showFooter = true,
  footerInScroll = true,
  maxWidth = 'max-w-5xl',
  incomingCount = 0,
  className = '',
  contentClassName = '',
  children,
}) {
  const isEmbedded = variant === 'embedded';
  const useNavbar = variant === 'navbar' || (variant === 'auto' && isAdmin);

  const mainOffset = isEmbedded
    ? 'min-h-0 w-full'
    : useNavbar
      ? 'pt-16'
      : 'ml-14 w-[calc(100%-3.5rem)] pt-14 sm:ml-60 sm:w-[calc(100%-15rem)]';

  const content = (
    <div className={`mx-auto w-full ${maxWidth} px-4 py-6 sm:px-6 sm:py-8 lg:px-8 ${className}`}>
      <div className={`space-y-6 ${contentClassName}`}>{children}</div>
    </div>
  );

  return (
    <>
      {isEmbedded ? null : useNavbar ? <Navbar /> : <Sidebar incomingCount={incomingCount} />}
      <main
        className={`flex ${isEmbedded ? 'min-h-0' : 'min-h-screen'} min-w-0 flex-col bg-[#F2EFE2] dark:bg-[#1D2324] transition-colors ${mainOffset}`}
      >
        <div className="flex-1">{content}</div>
        {!isEmbedded && showFooter && !footerInScroll && <Footer />}
      </main>
      {!isEmbedded && showFooter && footerInScroll && (
          <div className={useNavbar ? '' : 'ml-14 w-[calc(100%-3.5rem)] sm:ml-60 sm:w-[calc(100%-15rem)]'}>
          <Footer />
        </div>
      )}
    </>
  );
}

AppShell.propTypes = {
  variant: PropTypes.oneOf(['sidebar', 'navbar', 'auto', 'embedded']),
  isAdmin: PropTypes.bool,
  showFooter: PropTypes.bool,
  footerInScroll: PropTypes.bool,
  maxWidth: PropTypes.string,
  incomingCount: PropTypes.number,
  className: PropTypes.string,
  contentClassName: PropTypes.string,
  children: PropTypes.node,
};
