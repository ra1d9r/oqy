import { Redirect } from 'expo-router';

/** Old address of the reading list, now a part of the Learning tab. */
export default function Materials() {
  return <Redirect href="/learning" />;
}
