
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyBfn0_Je9B5-EJ6LPbLKpFbeAbs3zJqN-w",
  authDomain: "qr-generator-27018.firebaseapp.com",
  projectId: "qr-generator-27018",
  storageBucket: "qr-generator-27018.firebasestorage.app",
  messagingSenderId: "861431405933",
  appId: "1:861431405933:web:5fc75b48cff3ff81748e64",
  measurementId: "G-BPZ52SGM7X"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
const db = getFirestore(app);

export const firebaseSettings = {
    enabled: true,
    publicAppUrl: 'https://qr-generator-27018.web.app',
    config: firebaseConfig
};

export { app, db, analytics };