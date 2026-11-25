import { router } from 'expo-router';

/** Back to the tabs: pops to them if they are below, otherwise replaces this screen (page opened by a direct link). */
export const goHome = () => router.dismissTo('/');

export const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
