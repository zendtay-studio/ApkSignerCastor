package studio.zendtay.castor.signer.apk;

import org.spongycastle.asn1.x500.X500Name;
import org.spongycastle.asn1.x500.X500NameBuilder;
import org.spongycastle.asn1.x500.style.BCStyle;
import org.spongycastle.asn1.x509.BasicConstraints;
import org.spongycastle.asn1.x509.Extension;
import org.spongycastle.asn1.x509.KeyUsage;
import org.spongycastle.cert.jcajce.JcaX509CertificateConverter;
import org.spongycastle.cert.jcajce.JcaX509ExtensionUtils;
import org.spongycastle.cert.jcajce.JcaX509v3CertificateBuilder;
import org.spongycastle.operator.ContentSigner;
import org.spongycastle.operator.jcajce.JcaContentSignerBuilder;
import org.spongycastle.util.encoders.Base64;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.math.BigInteger;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.SecureRandom;
import java.security.cert.Certificate;
import java.security.cert.X509Certificate;
import java.security.spec.ECGenParameterSpec;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Date;
import java.util.Enumeration;
import java.util.List;
import java.util.Locale;

/**
 * Crea y lee llaveros de firma (JKS / PKCS12) con un certificado X.509
 * autofirmado. Es Java puro (sin Android) para poder probarlo también en el
 * escritorio; la app solo lo envuelve.
 */
public final class KeystoreFactory {

  private KeystoreFactory() {}

  /** Metadatos de un llavero (sin contraseñas). */
  public static final class Info {
    public String fileName;
    public String path;
    public String alias;
    public String type;
    public String keyAlg;
    public int keySize;
    public int sigAlgBits;
    public String md5;
    public String sha1;
    public String sha256;
    public String sha384;
    public String sha512;
    public String publicKeySha256;
    public String serial;
    public String sigAlg;
    public String issuer;
    public int certVersion;
    public String certPem;
    public String fileMd5;
    public String fileSha1;
    public String fileSha256;
    public String fileSha384;
    public String fileSha512;
    public String subject;
    public String cn;
    public String o;
    public String ou;
    public String l;
    public String st;
    public String c;
    public long notBefore;
    public long notAfter;
    public long createdAt;
    public long size;
  }

  public static Info create(
      File dir,
      String name,
      String alias,
      String storePass,
      String keyPass,
      String type,
      String alg,
      int keySize,
      int validityYears,
      String cn,
      String o,
      String ou,
      String l,
      String st,
      String c) throws Exception {

    if (dir == null) throw new IllegalArgumentException("Carpeta no válida");
    if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("No se pudo crear la carpeta de llaveros");
    if (storePass == null || storePass.length() < 8) throw new IllegalArgumentException("La contraseña debe tener al menos 8 caracteres");
    if (alias == null || alias.trim().isEmpty()) throw new IllegalArgumentException("Falta el alias");
    if (name == null || name.trim().isEmpty()) throw new IllegalArgumentException("Falta el nombre");

    String ksType = "PKCS12".equalsIgnoreCase(type) ? "PKCS12" : "JKS";
    if ("PKCS12".equals(ksType)) keyPass = storePass;
    if (keyPass == null || keyPass.length() < 8) throw new IllegalArgumentException("La contraseña de la clave debe tener al menos 8 caracteres");
    if (validityYears < 1) validityYears = 1;
    if (validityYears > 100) validityYears = 100;

    String keyAlg = "EC".equalsIgnoreCase(alg) ? "EC" : "RSA";
    if ("RSA".equals(keyAlg)) {
      if (keySize != 2048 && keySize != 3072 && keySize != 4096) keySize = 2048;
    } else {
      if (keySize != 256 && keySize != 384 && keySize != 521) keySize = 256;
    }

    String cleanAlias = alias.trim();
    if (!cleanAlias.matches("[A-Za-z0-9._-]+")) {
      throw new IllegalArgumentException("El alias solo admite letras, números, punto, guion y guion bajo");
    }
    String safeName = sanitize(name);
    String ext = "PKCS12".equals(ksType) ? ".p12" : ".jks";
    File file = uniqueFile(dir, safeName, ext);

    KeyPair kp = generateKeyPair(keyAlg, keySize);
    X509Certificate cert = selfSigned(kp, keyAlg, keySize, validityYears,
        cn == null ? "" : cn.trim(),
        o == null ? "" : o.trim(),
        ou == null ? "" : ou.trim(),
        l == null ? "" : l.trim(),
        st == null ? "" : st.trim(),
        c == null ? "" : c.trim().toUpperCase(Locale.ROOT));

    KeyStore ks = KeyStore.getInstance(ksType);
    ks.load(null, storePass.toCharArray());
    ks.setKeyEntry(cleanAlias, kp.getPrivate(), keyPass.toCharArray(), new Certificate[] { cert });
    try (FileOutputStream out = new FileOutputStream(file)) {
      ks.store(out, storePass.toCharArray());
    }

    Info info = describe(file, cleanAlias, cert, ksType);
    info.keyAlg = keyAlg;
    info.keySize = keySize;
    info.sigAlgBits = "EC".equals(keyAlg) ? keySize : keySize;
    info.createdAt = System.currentTimeMillis();
    info.size = file.length();
    return info;
  }

  /** Abre un llavero existente y devuelve sus metadatos; comprueba la contraseña. */
  public static Info inspect(File file, String storePass, String keyPass) throws Exception {
    if (file == null || !file.exists()) throw new IllegalArgumentException("El archivo no existe");
    char[] pass = storePass == null ? new char[0] : storePass.toCharArray();
    String type = file.getName().toLowerCase(Locale.ROOT).endsWith(".jks") ? "JKS" : "PKCS12";
    KeyStore ks;
    try {
      ks = load(file, type, pass);
    } catch (Exception first) {
      // Algunos exportadores ponen la extensión que no toca: probamos el otro formato.
      String other = "JKS".equals(type) ? "PKCS12" : "JKS";
      try {
        ks = load(file, other, pass);
        type = other;
      } catch (Exception second) {
        throw new IllegalArgumentException("Contraseña incorrecta o archivo de llavero no válido");
      }
    }
    String alias = firstKeyAlias(ks);
    if (alias == null) throw new IllegalArgumentException("El llavero no contiene ninguna clave privada");
    X509Certificate cert = (X509Certificate) ks.getCertificate(alias);
    if (cert == null) throw new IllegalArgumentException("El llavero no tiene certificado");
    String kpPass = keyPass == null || keyPass.isEmpty() ? storePass : keyPass;
    PrivateKey key = (PrivateKey) ks.getKey(alias, kpPass == null ? new char[0] : kpPass.toCharArray());
    if (key == null) throw new IllegalArgumentException("La contraseña de la clave no es correcta");
    Info info = describe(file, alias, cert, type);
    info.keyAlg = key.getAlgorithm();
    return info;
  }

  /** Comprueba que una clave privada sale con ese alias y contraseña. */
  public static boolean verifyPassword(File file, String storePass, String keyPass, String alias) throws Exception {
    KeyStore ks = open(file, storePass);
    String a = alias == null || alias.isEmpty() ? firstKeyAlias(ks) : alias;
    if (a == null) return false;
    PrivateKey key = (PrivateKey) ks.getKey(a, (keyPass == null || keyPass.isEmpty() ? storePass : keyPass).toCharArray());
    return key != null;
  }

  /**
   * Cambia alias y/o contraseñas de un llavero sin tocar la clave ni el
   * certificado: la huella SHA-256 y la firma siguen siendo las mismas.
   * La identidad del certificado (CN, O, validez) NO se puede editar sin
   * crear otro certificado, lo que cambiaría la huella.
   */
  public static Info update(
      File file,
      String currentStorePass,
      String currentKeyPass,
      String newAlias,
      String newStorePass,
      String newKeyPass) throws Exception {

    if (file == null || !file.exists()) throw new IllegalArgumentException("El llavero ya no existe");
    Info before = inspect(file, currentStorePass, currentKeyPass);

    String type = before.type;
    char[] oldStore = currentStorePass == null ? new char[0] : currentStorePass.toCharArray();
    char[] oldKey = (currentKeyPass == null || currentKeyPass.isEmpty() ? currentStorePass : currentKeyPass).toCharArray();

    KeyStore ks = load(file, type, oldStore);
    String oldAlias = firstKeyAlias(ks);
    if (oldAlias == null) throw new IllegalArgumentException("El llavero no contiene ninguna clave privada");
    PrivateKey key = (PrivateKey) ks.getKey(oldAlias, oldKey);
    if (key == null) throw new IllegalArgumentException("La contraseña de la clave no es correcta");
    Certificate[] chain = ks.getCertificateChain(oldAlias);
    if (chain == null || chain.length == 0) {
      Certificate cert = ks.getCertificate(oldAlias);
      if (cert == null) throw new IllegalArgumentException("El llavero no tiene certificado");
      chain = new Certificate[] { cert };
    }

    String alias = newAlias == null ? "" : newAlias.trim();
    if (alias.isEmpty()) alias = oldAlias;
    if (!alias.matches("[A-Za-z0-9._-]+")) {
      throw new IllegalArgumentException("El alias solo admite letras, números, punto, guion y guion bajo");
    }

    String storePass = newStorePass == null || newStorePass.isEmpty() ? currentStorePass : newStorePass;
    if (storePass == null || storePass.length() < 8) {
      throw new IllegalArgumentException("La contraseña debe tener al menos 8 caracteres");
    }
    String keyPass = newKeyPass == null || newKeyPass.isEmpty() ? storePass : newKeyPass;
    if ("PKCS12".equals(type)) keyPass = storePass;

    boolean aliasChanged = !alias.equals(oldAlias);
    boolean storeChanged = newStorePass != null && !newStorePass.isEmpty();
    boolean keyChanged = newKeyPass != null && !newKeyPass.isEmpty();
    if (aliasChanged || storeChanged || keyChanged) {
      if (aliasChanged) ks.deleteEntry(oldAlias);
      ks.setKeyEntry(alias, key, keyPass.toCharArray(), chain);
    }

    File tmp = new File(file.getParentFile(), file.getName() + ".tmp");
    File backup = new File(file.getParentFile(), file.getName() + ".bak");
    try (FileOutputStream out = new FileOutputStream(tmp)) {
      ks.store(out, storePass.toCharArray());
    }
    if (backup.exists()) backup.delete();
    if (!file.renameTo(backup)) throw new IllegalStateException("No se pudo preparar el reemplazo del llavero");
    if (!tmp.renameTo(file)) {
      backup.renameTo(file);
      tmp.delete();
      throw new IllegalStateException("No se pudo guardar el llavero");
    }
    backup.delete();

    Info after = inspect(file, storePass, keyPass);
    after.createdAt = before.createdAt;
    return after;
  }

  /** Abre un llavero sin fiarse de la extensión: algunos exportadores guardan un
   * PKCS12 con nombre .jks (o al revés). Se prueba el formato por extensión y,
   * si falla, el otro.
   */
  public static KeyStore open(File file, String storePass) throws Exception {
    if (file == null || !file.exists()) throw new IllegalArgumentException("No se encontró el llavero");
    char[] pass = storePass == null ? new char[0] : storePass.toCharArray();
    String type = guessType(file);
    try {
      return load(file, type, pass);
    } catch (Exception first) {
      String other = "JKS".equals(type) ? "PKCS12" : "JKS";
      try {
        return load(file, other, pass);
      } catch (Exception second) {
        throw new IllegalArgumentException("Contraseña incorrecta o archivo de llavero no válido");
      }
    }
  }

  public static String guessType(File file) {
    return file.getName().toLowerCase(Locale.ROOT).endsWith(".jks") ? "JKS" : "PKCS12";
  }

  public static String firstKeyAlias(KeyStore ks) throws Exception {
    Enumeration<String> en = ks.aliases();
    while (en.hasMoreElements()) {
      String a = en.nextElement();
      if (ks.isKeyEntry(a)) return a;
    }
    return null;
  }

  private static KeyStore load(File file, String type, char[] pass) throws Exception {
    KeyStore ks = KeyStore.getInstance(type);
    try (FileInputStream in = new FileInputStream(file)) {
      ks.load(in, pass);
    }
    return ks;
  }

  public static Info describe(File file, String alias, X509Certificate cert, String type) throws Exception {
    Info info = new Info();
    info.fileName = file.getName();
    info.path = file.getAbsolutePath();
    info.alias = alias;
    info.type = type;
    byte[] certDer = cert.getEncoded();
    info.md5 = digestHex("MD5", certDer);
    info.sha1 = digestHex("SHA-1", certDer);
    info.sha256 = digestHex("SHA-256", certDer);
    info.sha384 = digestHex("SHA-384", certDer);
    info.sha512 = digestHex("SHA-512", certDer);
    info.publicKeySha256 = digestHex("SHA-256", cert.getPublicKey().getEncoded());
    info.serial = cert.getSerialNumber().toString(16).toUpperCase(Locale.ROOT);
    info.sigAlg = cert.getSigAlgName();
    info.issuer = cert.getIssuerX500Principal().getName();
    info.certVersion = cert.getVersion();
    info.certPem = pem(certDer);
    info.subject = cert.getSubjectX500Principal().getName();
    info.notBefore = cert.getNotBefore().getTime();
    info.notAfter = cert.getNotAfter().getTime();
    info.size = file.length();
    try {
      String[] hashes = fileDigests(file);
      info.fileMd5 = hashes[0];
      info.fileSha1 = hashes[1];
      info.fileSha256 = hashes[2];
      info.fileSha384 = hashes[3];
      info.fileSha512 = hashes[4];
    } catch (Exception ignored) {
      // El archivo pudo moverse; los metadatos del certificado siguen válidos.
    }
    java.util.Map<String, String> rdn = new java.util.LinkedHashMap<>();
    for (String part : info.subject.split(",(?=(?:[^\"]*\"[^\"]*\")*[^\"]*$)")) {
      int eq = part.indexOf('=');
      if (eq > 0) rdn.put(part.substring(0, eq).trim().toUpperCase(Locale.ROOT), part.substring(eq + 1).trim().replace("\"", ""));
    }
    info.cn = value(rdn, "CN");
    info.o = value(rdn, "O");
    info.ou = value(rdn, "OU");
    info.l = value(rdn, "L");
    info.st = value(rdn, "ST");
    info.c = value(rdn, "C");
    try {
      info.keySize = keyBits(cert);
    } catch (Exception ignored) {
      info.keySize = 0;
    }
    return info;
  }

  private static int keyBits(X509Certificate cert) {
    java.security.PublicKey pk = cert.getPublicKey();
    if (pk instanceof java.security.interfaces.RSAPublicKey) {
      return ((java.security.interfaces.RSAPublicKey) pk).getModulus().bitLength();
    }
    if (pk instanceof java.security.interfaces.ECPublicKey) {
      return ((java.security.interfaces.ECPublicKey) pk).getParams().getCurve().getField().getFieldSize();
    }
    return 0;
  }

  private static String value(java.util.Map<String, String> map, String key) {
    String v = map.get(key);
    return v == null ? "" : v;
  }

  private static KeyPair generateKeyPair(String alg, int size) throws Exception {
    KeyPairGenerator kpg = KeyPairGenerator.getInstance(alg);
    if ("EC".equals(alg)) {
      String curve = size >= 521 ? "secp521r1" : size >= 384 ? "secp384r1" : "secp256r1";
      kpg.initialize(new ECGenParameterSpec(curve), new SecureRandom());
    } else {
      kpg.initialize(size, new SecureRandom());
    }
    return kpg.generateKeyPair();
  }

  private static X509Certificate selfSigned(
      KeyPair kp, String keyAlg, int keySize, int validityYears,
      String cn, String o, String ou, String l, String st, String c) throws Exception {

    X500NameBuilder nb = new X500NameBuilder(BCStyle.INSTANCE);
    if (!cn.isEmpty()) nb.addRDN(BCStyle.CN, cn);
    if (!ou.isEmpty()) nb.addRDN(BCStyle.OU, ou);
    if (!o.isEmpty()) nb.addRDN(BCStyle.O, o);
    if (!l.isEmpty()) nb.addRDN(BCStyle.L, l);
    if (!st.isEmpty()) nb.addRDN(BCStyle.ST, st);
    if (!c.isEmpty()) nb.addRDN(BCStyle.C, c);
    if (cn.isEmpty() && o.isEmpty() && ou.isEmpty()) nb.addRDN(BCStyle.CN, "Castor");
    X500Name subject = nb.build();

    long now = System.currentTimeMillis();
    Date notBefore = new Date(now - 5L * 60L * 1000L);
    Date notAfter = new Date(now + validityYears * 365L * 24L * 3600L * 1000L + 12L * 3600L * 1000L);
    BigInteger serial = new BigInteger(63, new SecureRandom()).add(BigInteger.ONE);

    JcaX509v3CertificateBuilder builder =
        new JcaX509v3CertificateBuilder(subject, serial, notBefore, notAfter, subject, kp.getPublic());

    JcaX509ExtensionUtils ext = new JcaX509ExtensionUtils();
    builder.addExtension(Extension.basicConstraints, true, new BasicConstraints(false));
    int usage = KeyUsage.digitalSignature;
    if ("RSA".equals(keyAlg)) usage |= KeyUsage.keyEncipherment;
    builder.addExtension(Extension.keyUsage, true, new KeyUsage(usage));
    builder.addExtension(Extension.subjectKeyIdentifier, false, ext.createSubjectKeyIdentifier(kp.getPublic()));

    String sigAlg;
    if ("EC".equals(keyAlg)) {
      sigAlg = keySize >= 384 ? "SHA384withECDSA" : "SHA256withECDSA";
    } else {
      sigAlg = "SHA256withRSA";
    }
    ContentSigner signer = new JcaContentSignerBuilder(sigAlg).build(kp.getPrivate());
    return new JcaX509CertificateConverter().getCertificate(builder.build(signer));
  }

  /** Huella SHA-256 del certificado en mayúsculas separada por dos puntos. */
  public static String fingerprint(X509Certificate cert) throws Exception {
    return hexColon(MessageDigest.getInstance("SHA-256").digest(cert.getEncoded()));
  }

  public static String fingerprint(byte[] der) throws Exception {
    return hexColon(MessageDigest.getInstance("SHA-256").digest(der));
  }

  /** Huella de unos bytes con el algoritmo indicado, en mayúsculas separada por dos puntos. */
  public static String digestHex(String alg, byte[] data) throws Exception {
    return hexColon(MessageDigest.getInstance(alg).digest(data));
  }

  /**
   * MD5, SHA-1, SHA-256, SHA-384 y SHA-512 del archivo en una sola pasada y
   * con un búfer fijo: no carga el archivo entero en memoria (un APK o AAB
   * firmado puede ocupar cientos de MB).
   */
  private static String[] fileDigests(File f) throws Exception {
    String[] algs = { "MD5", "SHA-1", "SHA-256", "SHA-384", "SHA-512" };
    MessageDigest[] digests = new MessageDigest[algs.length];
    for (int i = 0; i < algs.length; i++) digests[i] = MessageDigest.getInstance(algs[i]);
    try (FileInputStream in = new FileInputStream(f)) {
      byte[] buf = new byte[64 * 1024];
      int n;
      while ((n = in.read(buf)) > 0) {
        for (MessageDigest d : digests) d.update(buf, 0, n);
      }
    }
    String[] out = new String[digests.length];
    for (int i = 0; i < digests.length; i++) out[i] = hexColon(digests[i].digest());
    return out;
  }

  private static String pem(byte[] der) {
    String b64 = Base64.toBase64String(der);
    StringBuilder sb = new StringBuilder("-----BEGIN CERTIFICATE-----\n");
    for (int i = 0; i < b64.length(); i += 64) {
      sb.append(b64, i, Math.min(i + 64, b64.length())).append('\n');
    }
    sb.append("-----END CERTIFICATE-----");
    return sb.toString();
  }

  public static String hexColon(byte[] bytes) {
    StringBuilder sb = new StringBuilder(bytes.length * 3);
    for (int i = 0; i < bytes.length; i++) {
      if (i > 0) sb.append(':');
      sb.append(String.format(Locale.ROOT, "%02X", bytes[i] & 0xFF));
    }
    return sb.toString();
  }

  public static String sanitize(String name) {
    String s = Normalizer.normalize(name == null ? "" : name.trim(), Normalizer.Form.NFD)
        .replaceAll("\\p{M}+", "");
    s = s.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9._-]+", "-").replaceAll("-+", "-");
    s = s.replaceAll("^-+|-+$", "");
    if (s.isEmpty()) s = "llavero";
    if (s.length() > 48) s = s.substring(0, 48);
    return s;
  }

  private static File uniqueFile(File dir, String base, String ext) {
    File f = new File(dir, base + ext);
    int n = 2;
    while (f.exists()) {
      f = new File(dir, base + "-" + n + ext);
      n++;
    }
    return f;
  }
}
