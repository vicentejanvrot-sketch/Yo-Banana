# Yo-Banana
Yo banana AR VR Glasses

A voice-driven HUD for RayNeo glasses. One Expo (React Native) app for iPhone, Android and web.

The whole UI is a single 1920x1080 canvas (`src/components/HudFrame.tsx`), scaled to fit the phone.
With the glasses plugged in, the phone screen is mirrored, so the canvas is what you see through the lenses.
Black is see-through on the glasses, so every surface is black and only lines and text carry colour (`src/theme.ts`).

## Layout
- `App.tsx`: app shell (keep awake, landscape lock, scaling). Demo mode: tap for the next screen, long-press for Home.
- `src/screens/index.tsx`: the 10 screens (Home, app row, messages, music, YouTube corner, Travel One, My Feeds, Mail + Browser, Ask AI, social warning).
- `src/components/`: shared HUD pieces (panels, icons, clock, compass, map, voice line).
- `src/voice/`: always-on listening (`Voice.tsx`) and command matching in English, French, Spanish and Portuguese (Brazil) (`commands.ts`).
- `src/voice/reach.ts`: calls and texts ("call Mom", "text Paul saying I'm late", "WhatsApp Ana I'm here", "FaceTime Paul"). Looks the name up in Contacts (expo-contacts) and opens the phone's own call, Messages or WhatsApp screen filled in; iOS always needs one tap on Call or Send.
- `src/settings/`: per-user settings saved on the phone: language, custom wake phrase, and "Teach Yo Banana" voice training, which saves how the phone hears each phrase for this user. Opens on first launch; afterwards long-press Home or say "settings".
- `src/i18n.ts`: on-screen text in the four languages.

## Run
- `npm install`, then `npx expo start` and scan the QR code with Expo Go.
- Cloud builds: `eas build --platform ios --auto-submit` (TestFlight), `eas build --platform android`.
