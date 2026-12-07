// Configuração do Firebase do Lumen.
// Enquanto isto for null, o Lumen funciona só no aparelho (sem login e sem mesas online).
//
// Para ligar: Firebase Console › Configurações do projeto › Seus apps › app da Web ›
// "Configuração do SDK" › copie o objeto firebaseConfig e cole no lugar de null, assim:
//   export default { apiKey: '…', authDomain: '…', projectId: '…', storageBucket: '…', messagingSenderId: '…', appId: '…' };
// Esses valores identificam o projeto e podem ficar no site; quem protege os dados são as regras (firestore.rules).
export default {
  apiKey: "AIzaSyC04IYFeZAXF2oDJMb8OQGQcoo03DDSf64",
  authDomain: "lumen-5e16c.firebaseapp.com",
  projectId: "lumen-5e16c",
  storageBucket: "lumen-5e16c.firebasestorage.app",
  messagingSenderId: "318099150905",
  appId: "1:318099150905:web:f79d99529099f4893855e8"
};
