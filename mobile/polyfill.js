// polyfill.js
import { install } from 'react-native-quick-crypto'
// Synchronous localStorage backed by SQLite: lets lib/ code shared with the web app keep using localStorage.
import 'expo-sqlite/localStorage/install'

install()
