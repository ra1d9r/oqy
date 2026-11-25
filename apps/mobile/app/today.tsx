import { Redirect } from 'expo-router';

/** Old address of the main screen; installed copies and shared links still use it. */
export default function Today() {
  return <Redirect href="/" />;
}
