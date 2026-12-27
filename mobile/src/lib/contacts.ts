import * as Contacts from 'expo-contacts';

export interface PhoneEmailContact {
  id: string;
  name: string;
  email: string;
}

/**
 * Requests OS address-book permission and returns contacts that have an email address.
 */
export async function pickContactsWithEmail(): Promise<PhoneEmailContact[]> {
  const { status } = await Contacts.requestPermissionsAsync();
  if (status !== 'granted') {
    throw new Error('Contacts permission was denied.');
  }

  const { data } = await Contacts.getContactsAsync({
    fields: [Contacts.Fields.Emails, Contacts.Fields.Name],
  });

  const results: PhoneEmailContact[] = [];
  for (const c of data) {
    const email = c.emails?.[0]?.email?.trim().toLowerCase();
    if (email) {
      results.push({
        id: c.id ?? email,
        name: c.name || email.split('@')[0],
        email,
      });
    }
  }
  return results;
}
