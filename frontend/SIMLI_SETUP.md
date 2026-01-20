# Configuración de Simli Avatar

## 🔧 **Problema Detectado**

Si ves el mensaje "Configure API Key and Avatar ID", significa que las variables de entorno no están configuradas correctamente.

## 📝 **Pasos para Configurar**

### 1. Crear el archivo `.env` en la carpeta `frontend/`

Crea un nuevo archivo llamado `.env` directamente en la carpeta `frontend/` (no en la raíz del proyecto).

### 2. Agregar las variables de entorno

Copia y pega estas líneas en tu archivo `frontend/.env`:

```env
# Hume AI Configuration (ya existente)
HUME_EVI_CONFIG_ID=your_config_EVI_id_here

# Simli Configuration (NUEVO - requerido)
VITE_SIMLI_API_KEY=your_simli_api_key_here
VITE_SIMLI_AVATAR_ID=your_simli_avatar_id_here
```

### 3. Reiniciar el servidor de desarrollo

Después de crear/modificar el archivo `.env`, **reinicia el servidor de desarrollo**:

```bash
# Detén el servidor (Ctrl+C)
# Luego reinicia
npm run dev
```

## 🔑 **Cómo obtener las credenciales de Simli**

1. Regístrate en [Simli](https://www.simli.com/)
2. Ve al dashboard de desarrolladores
3. Obtén tu **API Key**
4. Crea o selecciona un **Avatar** y copia su **ID**
5. Reemplaza los valores `your_simli_*_here` con tus credenciales reales

## 🐛 **Debug**

Si aún no funciona después de seguir estos pasos:

1. Verifica que el archivo `.env` esté en `frontend/.env` (no en la raíz)
2. Asegúrate de que no haya espacios alrededor del `=` en las variables
3. Reinicia completamente el servidor de desarrollo
4. Abre la consola del navegador (F12) para ver logs de debug

## 🎤 **Integración con Audio de Hume**

Esta aplicación está configurada para usar **la voz generada por Hume AI** directamente con el avatar de Simli. Esto significa:

- ✅ **No necesitas configurar VITE_SIMLI_VOICE_ID** - el avatar recibe audio externo
- ✅ **El audio de Hume se envía directamente al avatar** para lip-sync en tiempo real

## ✅ **Verificación**

Una vez configurado correctamente, deberías ver:
- El avatar de Simli apareciendo en lugar del mensaje de configuración
- Logs en la consola indicando que la inicialización fue exitosa
- Lip-sync funcionando cuando Hume genera audio