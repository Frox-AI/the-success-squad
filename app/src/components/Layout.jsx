import { Fragment, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useSquad } from "../state.jsx";
import { Button as CossButton } from "./coss/button.tsx";
import { Avatar, AvatarFallback } from "./coss/avatar.tsx";
import { Kbd, KbdGroup } from "./coss/kbd.tsx";
import {
  Command, CommandCollection, CommandDialog, CommandDialogPopup, CommandDialogTrigger,
  CommandEmpty, CommandFooter, CommandGroup, CommandGroupLabel, CommandInput,
  CommandItem, CommandList, CommandPanel, CommandShortcut,
} from "./coss/command.tsx";

/* Shared shell: sticky header (solid, reserved space — content never slides
   under text), mobile menu expands in-flow below the header, footer blocks. */

export const ROUTES = [
  ["/learn", "learn"], ["/practice", "practice"], ["/mock-test", "mock"],
  ["/papers", "papers"], ["/games", "games"], ["/tutor", "tutor"],
  ["/doubts", "doubts"], ["/teacher", "teacher"],
];

function Palette() {
  const { t } = useSquad();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    const down = (e) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); setOpen((o) => !o); }
    };
    addEventListener("keydown", down);
    return () => removeEventListener("keydown", down);
  }, []);
  const groups = [{
    value: t.find,
    items: [["/", t.home], ...ROUTES.map(([path, key]) => [path, t[key]])]
      .map(([value, label]) => ({ value, label })),
  }];
  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandDialogTrigger render={<CossButton variant="outline" size="sm" className="min-h-11" />}>
        <span className="hidden md:inline">{t.find}</span>
        <KbdGroup><Kbd>Ctrl</Kbd><Kbd>K</Kbd></KbdGroup>
      </CommandDialogTrigger>
      <CommandDialogPopup>
        <Command items={groups}>
          <CommandInput placeholder={`${t.find}…`} />
          <CommandPanel>
            <CommandEmpty>No such page in this book.</CommandEmpty>
            <CommandList>
              {(group) => (
                <Fragment key={group.value}>
                  <CommandGroup items={group.items}>
                    <CommandGroupLabel>{group.value}</CommandGroupLabel>
                    <CommandCollection>
                      {(item) => (
                        <CommandItem key={item.value} value={item.value}
                          onClick={() => { setOpen(false); navigate(item.value); }}>
                          <span className="flex-1">{item.label}</span>
                          <CommandShortcut>↵</CommandShortcut>
                        </CommandItem>
                      )}
                    </CommandCollection>
                  </CommandGroup>
                </Fragment>
              )}
            </CommandList>
          </CommandPanel>
          <CommandFooter><span>Arrows move, Enter opens, Esc closes</span></CommandFooter>
        </Command>
      </CommandDialogPopup>
    </CommandDialog>
  );
}

export default function Layout() {
  const { lang, setLang, dark, setDark, cls, t } = useSquad();
  const [menu, setMenu] = useState(false);
  const location = useLocation();

  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); setMenu(false); }, [location.pathname]);

  const navCls = ({ isActive }) =>
    `ink-link inline-flex items-center min-h-11 px-1 font-bold ${isActive ? "text-[var(--rani)]" : ""}`;

  return (
    <div className="min-h-screen flex flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-marigold focus:text-inkfixed focus:px-4 focus:py-3 focus:font-bold">
        Skip to content
      </a>
      <header className="sticky top-0 z-40 bg-[var(--paper)] border-b-[3px] border-[var(--line)]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 min-h-16 py-2 flex items-center gap-3 flex-wrap">
          <Link to="/" className="flex items-center gap-3 min-h-11" aria-label="The Success Squad, home">
            <Avatar className="size-11 shrink-0 border-[2.5px] border-inkfixed">
              <AvatarFallback className="bg-marigold text-inkfixed font-black">SS</AvatarFallback>
            </Avatar>
            <span className="leading-none">
              <span className="block font-black text-lg uppercase" style={{ fontFamily: "var(--font-display)" }}>Success Squad</span>
              <span className="block text-sm font-semibold text-[var(--ink-soft)]">with Abhishek Sir · {t.classWord} {cls}</span>
            </span>
          </Link>
          <nav className="hidden xl:flex gap-5 ml-4" aria-label="Pages">
            {ROUTES.slice(0, 6).map(([path, key]) => (
              <NavLink key={path} to={path} className={navCls}>{t[key]}</NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Palette />
            <button className="btn btn-ghost min-h-11 px-3" aria-pressed={lang === "hi"}
              onClick={() => setLang(lang === "hi" ? "en" : "hi")}>
              {lang === "hi" ? "English" : "हिंदी"}
            </button>
            <button className="btn btn-ghost min-h-11 px-3" aria-pressed={dark} aria-label="Dark mode"
              onClick={() => setDark(!dark)}>
              {dark ? "Day" : "Night"}
            </button>
            <button className="btn btn-primary min-h-11 px-4 xl:hidden" aria-expanded={menu}
              onClick={() => setMenu(!menu)}>
              {menu ? t.close : t.menu}
            </button>
          </div>
        </div>
        {menu && (
          <nav className="xl:hidden border-t-2 border-[var(--line)] bg-[var(--paper-2)]" aria-label="Pages">
            <div className="mx-auto max-w-6xl px-4 sm:px-6 py-3 grid grid-cols-2 gap-1">
              <NavLink to="/" end className={navCls}>{t.home}</NavLink>
              {ROUTES.map(([path, key]) => (
                <NavLink key={path} to={path} className={navCls}>{t[key]}</NavLink>
              ))}
            </div>
          </nav>
        )}
      </header>

      <main id="main" className="flex-1">
        <div key={location.pathname} className="page-enter">
          <Outlet />
        </div>
      </main>

      <footer className="bg-night text-chalk border-t-[3px] border-inkfixed">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-12 grid gap-10 md:grid-cols-3">
          <div>
            <p className="text-3xl font-black uppercase" style={{ fontFamily: "var(--font-display)" }}>
              Success<br />Squad
            </p>
            <p className="mt-3">
              <span className="sticker" style={{ background: "var(--marigold)", color: "var(--ink-fixed)" }}>padhai, full power</span>
            </p>
            <p className="mt-4 opacity-80">with Abhishek Sir. Classes 1 to 10, Hindi and English, free.</p>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-4 content-start">
            <NavLink to="/" end className="ink-link inline-flex min-h-11 items-center font-bold">{t.home}</NavLink>
            {ROUTES.map(([path, key]) => (
              <NavLink key={path} to={path} className="ink-link inline-flex min-h-11 items-center font-bold">{t[key]}</NavLink>
            ))}
          </nav>
          <div className="space-y-3 opacity-90">
            <p><strong>Contact:</strong> to be added by the academy (no fake number here).</p>
            <p><strong>Accounts:</strong> Google sign-in and mobile OTP arrive with the auth phase.</p>
            <p><strong>Community:</strong> opens only with moderation and child-safety rules in place.</p>
            <p>Sample papers belong to their sources (CBSE and others) and are shown inside this site with attribution.</p>
            <p>Privacy, terms and community guidelines will be published before accounts open.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
