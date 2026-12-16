import { HttpClientTestingModule } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { RouterTestingModule } from '@angular/router/testing';
import { Subject, of, throwError } from 'rxjs';

import { NgHcaptchaService } from 'ng-hcaptcha';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { ChipModule } from 'primeng/chip';
import { DialogModule } from 'primeng/dialog';
import { FileUploadModule } from 'primeng/fileupload';
import { InputTextModule } from 'primeng/inputtext';
import { MessagesModule } from 'primeng/messages';
import { PanelModule } from 'primeng/panel';
import { SelectButtonModule } from 'primeng/selectbutton';
import { TableModule } from 'primeng/table';
import { TooltipModule } from 'primeng/tooltip';

import { FilesService, JobsService, JobType } from 'src/app/api/mmli-backend/v1';
import { BytesPipe } from 'src/app/pipes/bytes.pipe';
import { BackendService, ExampleKey } from 'src/app/services/backend.service';
import { TrackingService } from 'src/app/services/tracking.service';
import { UserInfo, UserInfoService } from 'src/app/services/user-info.service';
import { StructureFileUploadComponent } from '../structure-file-upload/structure-file-upload.component';
import { ConfigurationComponent } from './configuration.component';

describe('ConfigurationComponent', () => {
  let component: ConfigurationComponent;
  let fixture: ComponentFixture<ConfigurationComponent>;
  let filesApiSpy: jasmine.SpyObj<FilesService>;
  let jobsApiSpy: jasmine.SpyObj<JobsService>;
  let backendServiceSpy: jasmine.SpyObj<BackendService>;
  let userInfoSubject: Subject<UserInfo | undefined>;

  beforeEach(async () => {
    filesApiSpy = jasmine.createSpyObj<FilesService>('FilesService', ['uploadFileBucketNameUploadPost']);
    jobsApiSpy = jasmine.createSpyObj<JobsService>('JobsService', ['createJobJobTypeJobsPost']);
    backendServiceSpy = jasmine.createSpyObj<BackendService>('BackendService', [
      'getExampleJobPostResponse',
      'addEmail',
      'removeEmail',
    ]);
    backendServiceSpy.getExampleJobPostResponse.and.returnValue(
      of({ jobId: ExampleKey.EXAMPLE1, url: '', status: 'completed', created_at: '' })
    );
    backendServiceSpy.addEmail.and.returnValue(of({ status: 'ok' } as any));
    backendServiceSpy.removeEmail.and.returnValue(of({ status: 'ok' } as any));
    userInfoSubject = new Subject<UserInfo | undefined>();

    await TestBed.configureTestingModule({
      imports: [
        FormsModule,
        HttpClientTestingModule,
        NoopAnimationsModule,
        RouterTestingModule,
        ButtonModule,
        CheckboxModule,
        ChipModule,
        DialogModule,
        FileUploadModule,
        InputTextModule,
        MessagesModule,
        PanelModule,
        SelectButtonModule,
        TableModule,
        TooltipModule,
      ],
      declarations: [ConfigurationComponent, StructureFileUploadComponent, BytesPipe],
      providers: [
        { provide: FilesService, useValue: filesApiSpy },
        { provide: JobsService, useValue: jobsApiSpy },
        { provide: BackendService, useValue: backendServiceSpy },
        { provide: UserInfoService, useValue: { userInfo: userInfoSubject } },
        { provide: TrackingService, useValue: jasmine.createSpyObj('TrackingService', ['trackUploadData']) },
        { provide: NgHcaptchaService, useValue: jasmine.createSpyObj('NgHcaptchaService', ['verify']) },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ConfigurationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create with idle file rows', () => {
    expect(component).toBeTruthy();
    expect(component.fileUploadArray.length).toBe(2);
    expect(component.fileUploadArray[0].status).toBe('idle');
    expect(component.hasAnyFileBeenUploaded()).toBeFalse();
    expect(component.isSubmitDisabled()).toBeTrue();
  });

  it('should serialize concurrent uploads so both files share one minted jobId', () => {
    const firstResponse$ = new Subject<any>();
    const secondResponse$ = new Subject<any>();
    filesApiSpy.uploadFileBucketNameUploadPost.and.returnValues(firstResponse$, secondResponse$);

    const coresFile = new File(['cores'], 'cores.cdxml');
    const subsFile = new File(['subs'], 'subs.cdxml');

    component.onUploadedFile(coresFile, component.fileUploadArray[0]);
    component.onUploadedFile(subsFile, component.fileUploadArray[1]);

    expect(component.pendingUploads).toBe(2);
    expect(component.fileUploadArray[0].status).toBe('processing');
    expect(component.fileUploadArray[1].status).toBe('processing');
    expect(filesApiSpy.uploadFileBucketNameUploadPost).toHaveBeenCalledTimes(1);
    expect(filesApiSpy.uploadFileBucketNameUploadPost).toHaveBeenCalledWith(JobType.Molli, coresFile, undefined);

    firstResponse$.next({ jobID: 'job-123' });
    firstResponse$.complete();

    expect(component.jobId).toBe('job-123');
    expect(component.fileUploadArray[0].status).toBe('success');
    expect(filesApiSpy.uploadFileBucketNameUploadPost).toHaveBeenCalledTimes(2);
    expect(filesApiSpy.uploadFileBucketNameUploadPost).toHaveBeenCalledWith(JobType.Molli, subsFile, 'job-123');

    secondResponse$.next({ jobID: 'job-123' });
    secondResponse$.complete();

    expect(component.pendingUploads).toBe(0);
    expect(component.fileUploadArray[1].status).toBe('success');
    expect(component.isSubmitDisabled()).toBeFalse();
  });

  it('should allow concurrent second upload to recover if first upload fails', () => {
    const firstResponse$ = new Subject<any>();
    const secondResponse$ = new Subject<any>();
    filesApiSpy.uploadFileBucketNameUploadPost.and.returnValues(firstResponse$, secondResponse$);

    const coresFile = new File(['cores'], 'cores.cdxml');
    const subsFile = new File(['subs'], 'subs.cdxml');

    component.onUploadedFile(coresFile, component.fileUploadArray[0]);
    component.onUploadedFile(subsFile, component.fileUploadArray[1]);

    firstResponse$.error(new Error('first failed'));

    expect(component.fileUploadArray[0].uploadedFile).toBeNull();
    expect(component.fileUploadArray[0].status).toBe('error');
    expect(component.hasBackendError).toBeTrue();
    expect(component.jobFailedMessages[0].detail).toContain('cores.cdxml');

    expect(filesApiSpy.uploadFileBucketNameUploadPost).toHaveBeenCalledTimes(2);
    expect(filesApiSpy.uploadFileBucketNameUploadPost).toHaveBeenCalledWith(JobType.Molli, subsFile, undefined);

    secondResponse$.next({ jobID: 'job-456' });
    secondResponse$.complete();

    expect(component.jobId).toBe('job-456');
    expect(component.fileUploadArray[1].status).toBe('success');
    expect(component.fileUploadArray[1].uploadedFile).toBe(subsFile);
  });

  it('should treat 200 upload response without jobID as an error', () => {
    filesApiSpy.uploadFileBucketNameUploadPost.and.returnValue(of({} as any));
    const coresFile = new File(['cores'], 'cores.cdxml');

    component.onUploadedFile(coresFile, component.fileUploadArray[0]);

    expect(component.jobId).toBe('');
    expect(component.fileUploadArray[0].uploadedFile).toBeNull();
    expect(component.fileUploadArray[0].status).toBe('error');
    expect(component.hasBackendError).toBeTrue();
  });

  it('should cancel in-flight upload and reset jobId when all files are removed', () => {
    const firstResponse$ = new Subject<any>();
    filesApiSpy.uploadFileBucketNameUploadPost.and.returnValue(firstResponse$);

    const coresFile = new File(['cores'], 'cores.cdxml');
    component.onUploadedFile(coresFile, component.fileUploadArray[0]);
    expect(component.pendingUploads).toBe(1);

    component.removeFile(component.fileUploadArray[0]);

    expect(component.pendingUploads).toBe(0);
    expect(component.fileUploadArray[0].uploadedFile).toBeNull();
    expect(component.fileUploadArray[0].status).toBe('idle');
    expect(component.jobId).toBe('');
  });

  it('should allow example mode submission even when disableCopyPaste is true', () => {
    component.disableCopyPaste = true;
    component.selectedInputMethod = 'use_example';
    expect(component.isSubmitDisabled()).toBeFalse();

    component.selectedInputMethod = 'copy_and_paste';
    expect(component.isSubmitDisabled()).toBeTrue();
  });

  it('should extract FastAPI string and array detail messages on job submission error', () => {
    component.handleJobSubmissionError({ error: { detail: 'Job already exists' } });
    expect(component.jobFailedMessages[0].detail).toContain('Job already exists');

    component.handleJobSubmissionError({ error: { detail: [{ msg: 'field required' }] } });
    expect(component.jobFailedMessages[0].detail).toContain('field required');
  });

  it('should prevent double submission while job creation request is in flight', () => {
    const createJob$ = new Subject<any>();
    jobsApiSpy.createJobJobTypeJobsPost.and.returnValue(createJob$);

    component.jobId = 'job-789';
    component.fileUploadArray[0].uploadedFile = new File(['c'], 'cores.cdxml');
    component.fileUploadArray[1].uploadedFile = new File(['s'], 'subs.cdxml');

    component.submitData();
    expect(component.isSubmitting).toBeTrue();
    expect(component.isSubmitDisabled()).toBeTrue();

    component.submitData();
    expect(jobsApiSpy.createJobJobTypeJobsPost).toHaveBeenCalledTimes(1);

    createJob$.error({ error: { detail: 'boom' } });
    expect(component.isSubmitting).toBeFalse();
    expect(component.jobFailedMessages[0].detail).toContain('boom');
  });
});
