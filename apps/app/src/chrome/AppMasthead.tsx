import {
  Button,
  Masthead,
  MastheadBrand,
  MastheadContent,
  MastheadLogo,
  MastheadMain,
  MastheadToggle,
  PageToggleButton,
  Toolbar,
  ToolbarContent,
  ToolbarGroup,
  ToolbarItem,
} from '@patternfly/react-core';
import { useState, type CSSProperties } from 'react';
import AttentionBellIcon from '@patternfly/react-icons/dist/esm/icons/attention-bell-icon';
import BellIcon from '@patternfly/react-icons/dist/esm/icons/bell-icon';
import CommentsIcon from '@patternfly/react-icons/dist/esm/icons/comments-icon';
import { useChat } from '../chat/ChatProvider';
import { product } from '../config/product';
import { ProfileMenu } from './ProfileMenu';
import { MenuIcon } from './MenuIcon';
import { SettingsMenu } from './SettingsMenu';
import './AppMasthead.css';

/**
 * The logo: the brand's own file, with its reversed copy shown in dark mode. Both pictures are decorative: the link
 * around them is named in configuration, beginning with the words they show, so the name never depends on which copy is
 * showing. The product name as text stands in until the file is there, or if it cannot be loaded, and the link is then named
 * for it (design system spec 4.1, Brand logo).
 */
function BrandLogo({ failed, onFail }: { failed: boolean; onFail: () => void }) {
  const { logo } = product;
  if (failed || !logo) return <span className="app-masthead__name">{product.name}</span>;
  // A look's logo is a data: address already; a brand's is a file the app serves.
  const src = (file: string) => (file.startsWith('data:') ? file : `${import.meta.env.BASE_URL}${file}`);
  return (
    <span className="app-brand" style={logo.scale ? ({ '--app-brand-logo-scale': logo.scale } as CSSProperties) : undefined}>
      <img src={src(logo.light)} alt="" className={`app-brand__logo${logo.dark ? ' app-brand__light' : ''}`} onError={onFail} />
      {logo.dark && <img src={src(logo.dark)} alt="" aria-hidden="true" className="app-brand__logo app-brand__dark" onError={onFail} />}
    </span>
  );
}

/**
 * Platform chrome (design system spec, section 4.1): the sidebar's menu button and the text logo on the left;
 * Ask, then notifications, settings and profile on the right. Ask opens the chat panel, a conversation with the
 * platform for a search or a question (section 4.1, Ask). The right-hand items stay
 * visible at every width, on one row with the logo, as icon buttons with
 * accessible names.
 *
 * Notifications opens the notification drawer; its badge shows the unread count,
 * and its name says how many are unread. Settings opens a menu with Appearance
 * (section 4.2). Profile opens a menu with who the person is.
 */
export function AppMasthead({
  isSidebarOpen,
  onSidebarToggle,
  notifications,
}: {
  isSidebarOpen: boolean;
  onSidebarToggle: () => void;
  notifications?: { unread: number; isExpanded: boolean; onToggle: () => void };
}) {
  const unread = notifications?.unread ?? 0;
  const chat = useChat();
  const [logoFailed, setLogoFailed] = useState(false);
  const logoName = logoFailed ? product.name : (product.logo?.name ?? product.name);
  return (
    <Masthead display={{ default: 'inline' }} className="app-masthead">
      <MastheadMain className="app-masthead__main">
        <MastheadToggle>
          <PageToggleButton isSidebarOpen={isSidebarOpen} onSidebarToggle={onSidebarToggle} aria-label="Navigation" className="app-menu-toggle" icon={<MenuIcon />} />
        </MastheadToggle>
        <MastheadBrand className="app-masthead__brand">
          <MastheadLogo href={product.homeHref} className="app-masthead__logo" aria-label={logoName}>
            <BrandLogo failed={logoFailed} onFail={() => setLogoFailed(true)} />
          </MastheadLogo>
        </MastheadBrand>
      </MastheadMain>
      <MastheadContent>
        <Toolbar isFullHeight isStatic>
          <ToolbarContent>
            <ToolbarGroup
              variant="action-group-plain"
              align={{ default: 'alignEnd' }}
              gap={{ default: 'gapNone', md: 'gapMd' }}
            >
              <ToolbarItem>
                {/* Speech bubbles, not a magnifier: a conversation with the platform (design system spec 4.1, Ask). */}
                <Button
                  ref={chat.trigger}
                  variant="plain"
                  icon={<CommentsIcon />}
                  aria-label="Ask"
                  aria-expanded={chat.isOpen}
                  aria-controls="app-chat"
                  onClick={chat.toggle}
                />
              </ToolbarItem>
              <ToolbarItem>
                {/* A plain icon button like Settings and Profile, with the unread count as its badge (design system spec 4.1). */}
                <Button
                  variant="plain"
                  icon={unread ? <AttentionBellIcon /> : <BellIcon />}
                  {...(unread ? { countOptions: { count: unread, isRead: false } } : {})}
                  aria-expanded={notifications?.isExpanded ?? false}
                  onClick={notifications?.onToggle}
                  aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
                />
              </ToolbarItem>
              <ToolbarItem>
                <SettingsMenu />
              </ToolbarItem>
              <ToolbarItem>
                <ProfileMenu />
              </ToolbarItem>
            </ToolbarGroup>
          </ToolbarContent>
        </Toolbar>
      </MastheadContent>
    </Masthead>
  );
}
