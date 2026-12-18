import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FileUpload } from 'primeng/fileupload';

@Component({
  selector: 'app-structure-file-upload',
  templateUrl: './structure-file-upload.component.html',
  styleUrls: ['./structure-file-upload.component.scss']
})
export class StructureFileUploadComponent {
  @Input() type: string = 'core'; // core OR substituent

  @Output() onUploadedFile = new EventEmitter<File>();

  onUpload(e: any, fileUpload?: FileUpload) {
    if (e?.files?.length) {
      this.onUploadedFile.emit(e.files[0]);
      fileUpload?.clear();
    }
  }
}
