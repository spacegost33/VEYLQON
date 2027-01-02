// Only user-selected Android Storage Access Framework directories. No broad storage permission.
import * as Files from 'expo-file-system/legacy';
export async function saveUserSelectedFile(file){
 const saf=Files.StorageAccessFramework,permission=await saf.requestDirectoryPermissionsAsync();if(!permission.granted)return false;
 let uri;try{uri=await saf.createFileAsync(permission.directoryUri,file.name.replace(/\.[^.]+$/,''),file.mime);await saf.writeAsStringAsync(uri,file.data,{encoding:Files.EncodingType.Base64});return true}catch(e){if(uri)try{await Files.deleteAsync(uri,{idempotent:true})}catch{}throw Error('Could not save the file in the selected folder.')}
}
