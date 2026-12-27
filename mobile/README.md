# split-karo Mobile (React Native + Expo)

Reuses the exact TypeScript split/balance engine (`../src/lib/splits.ts`, `../src/lib/money.ts`) and Supabase backend.

## Setup

```bash
cd mobile
npm install
```

Create `mobile/.env` (git-ignored) with your Supabase project credentials:

```env
EXPO_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key-here
```

Start the Expo dev server:

```bash
npx expo start
```

## Address Book & Contacts
- Uses `expo-contacts` (`src/lib/contacts.ts`) to read email addresses from the phone's address book with user permission.
- Uses `get_known_contacts` and `add_known_member` RPCs to directly add registered users you've shared a group with before.
