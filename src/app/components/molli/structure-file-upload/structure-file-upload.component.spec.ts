import { HttpClientTestingModule } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { FileUploadModule } from 'primeng/fileupload';

import { BytesPipe } from 'src/app/pipes/bytes.pipe';
import { StructureFileUploadComponent } from './structure-file-upload.component';

describe('StructureFileUploadComponent', () => {
  let component: StructureFileUploadComponent;
  let fixture: ComponentFixture<StructureFileUploadComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HttpClientTestingModule, NoopAnimationsModule, FileUploadModule],
      declarations: [StructureFileUploadComponent, BytesPipe],
    }).compileComponents();

    fixture = TestBed.createComponent(StructureFileUploadComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should emit the selected file on uploadHandler callback', () => {
    const emitSpy = spyOn(component.onUploadedFile, 'emit');
    const file = new File(['<CDXML/>'], 'cores.cdxml', { type: 'application/xml' });

    component.onUpload({ files: [file] });

    expect(emitSpy).toHaveBeenCalledOnceWith(file);
  });

  it('should ignore empty upload events', () => {
    const emitSpy = spyOn(component.onUploadedFile, 'emit');

    component.onUpload({ files: [] });
    component.onUpload(null);

    expect(emitSpy).not.toHaveBeenCalled();
  });
});
