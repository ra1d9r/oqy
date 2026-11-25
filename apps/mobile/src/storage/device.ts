import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppStore } from './appStore';

/**
 * AsyncStorage: a small key-value store that works the same on Android
 * (native storage) and on the web (localStorage), which is all we need for
 * a profile, one pack and a log of a few hundred entries. expo-sqlite would
 * add a WASM build and special server headers on the web for no gain here.
 */
export const deviceStore = new AppStore(AsyncStorage);
